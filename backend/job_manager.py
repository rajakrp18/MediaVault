import asyncio
import json
import time
from typing import Dict, Any, AsyncGenerator, List, Tuple


class JobManager:
    def __init__(self):
        self.jobs: Dict[str, Dict[str, Any]] = {}
        # Store (event_loop, asyncio.Queue) pairs so background threads notify safely
        self.listeners: Dict[str, List[Tuple[asyncio.AbstractEventLoop, asyncio.Queue]]] = {}
        self._last_emit: Dict[str, float] = {}

    def create_job(self, job_id: str, url: str, mode: str, format_type: str, quality: str) -> Dict[str, Any]:
        job_data = {
            "job_id": job_id,
            "url": url,
            "mode": mode,
            "format_type": format_type,
            "quality": quality,
            "status": "queued",
            "stage": "Queued for extraction...",
            "progress": 0.0,
            "speed": "Initializing...",
            "eta": "Calculating...",
            "downloaded_bytes": 0,
            "total_bytes": 0,
            "filename": None,
            "filepath": None,
            "error": None,
            "title": "Initializing...",
            "thumbnail": None,
            "created_at": time.time(),
        }
        self.jobs[job_id] = job_data
        self.listeners[job_id] = []
        self._last_emit[job_id] = 0.0
        return job_data

    def get_job(self, job_id: str) -> Dict[str, Any]:
        return self.jobs.get(job_id)

    def update_job(self, job_id: str, updates: Dict[str, Any], force: bool = False):
        if job_id not in self.jobs:
            return

        prev_status = self.jobs[job_id].get("status")
        self.jobs[job_id].update(updates)
        next_status = self.jobs[job_id].get("status")

        # Always emit state transitions immediately; throttle high-frequency downloading ticks
        now = time.monotonic()
        is_transition = (next_status != prev_status) or next_status in ("completed", "error", "processing")
        if not force and not is_transition and (now - self._last_emit.get(job_id, 0.0) < 0.15):
            return

        self._last_emit[job_id] = now
        self._notify_listeners(job_id)

    def subscribe(self, job_id: str) -> Tuple[asyncio.AbstractEventLoop, asyncio.Queue]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue = asyncio.Queue()
        entry = (loop, queue)
        if job_id not in self.listeners:
            self.listeners[job_id] = []
        self.listeners[job_id].append(entry)

        if job_id in self.jobs:
            queue.put_nowait(dict(self.jobs[job_id]))

        return entry

    def unsubscribe(self, job_id: str, entry: Tuple[asyncio.AbstractEventLoop, asyncio.Queue]):
        if job_id in self.listeners and entry in self.listeners[job_id]:
            self.listeners[job_id].remove(entry)

    def _notify_listeners(self, job_id: str):
        if job_id in self.listeners and job_id in self.jobs:
            data = dict(self.jobs[job_id])
            for loop, queue in list(self.listeners[job_id]):
                try:
                    if not loop.is_closed():
                        loop.call_soon_threadsafe(queue.put_nowait, data)
                except Exception:
                    pass

    async def event_generator(self, job_id: str) -> AsyncGenerator[Dict[str, Any], None]:
        entry = self.subscribe(job_id)
        _, queue = entry
        try:
            while True:
                data = await queue.get()
                yield {
                    "event": "update",
                    "data": json.dumps(data),
                }
                if data.get("status") in ("completed", "error"):
                    break
        finally:
            self.unsubscribe(job_id, entry)


job_manager = JobManager()
