import React, { useState, useEffect, useCallback } from 'react';
import {
  FolderDown,
  Video,
  Music,
  Download,
  Trash2,
  Play,
  RefreshCw,
  HardDrive,
  FileText,
  CheckSquare,
  Square,
  Search,
  AlertCircle,
  X,
} from 'lucide-react';
import { downloadZipArchive } from '../lib/api';

export default function FileLibrary({ API_BASE, onLibraryChanged }) {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [activeMedia, setActiveMedia] = useState(null);
  const [selectedNames, setSelectedNames] = useState([]);
  const [confirmDeleteName, setConfirmDeleteName] = useState(null);
  const [zipLoading, setZipLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchFiles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/files`);
      const data = await res.json();
      if (data.success && Array.isArray(data.files)) {
        setFiles(data.files);
        if (onLibraryChanged) onLibraryChanged(data.files.length);
      }
    } catch {
      setError('Could not load saved files from backend.');
    } finally {
      setLoading(false);
    }
  }, [API_BASE, onLibraryChanged]);

  useEffect(() => {
    let active = true;
    const loadInitial = async () => {
      setLoading(true);
      try {
        const res = await fetch(`${API_BASE}/api/files`);
        const data = await res.json();
        if (active && data.success && Array.isArray(data.files)) {
          setFiles(data.files);
          if (onLibraryChanged) onLibraryChanged(data.files.length);
        }
      } catch {
        if (active) setError('Could not reach backend file library.');
      } finally {
        if (active) setLoading(false);
      }
    };
    loadInitial();
    return () => {
      active = false;
    };
  }, [API_BASE, onLibraryChanged]);

  const handleDelete = async (filename) => {
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/files/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (data.success) {
        const nextFiles = files.filter((f) => f.name !== filename);
        setFiles(nextFiles);
        setSelectedNames((prev) => prev.filter((name) => name !== filename));
        if (activeMedia?.name === filename) setActiveMedia(null);
        setConfirmDeleteName(null);
        if (onLibraryChanged) onLibraryChanged(nextFiles.length);
      } else {
        setError('Could not delete the requested file.');
      }
    } catch {
      setError('Could not reach backend to delete file.');
    }
  };

  const filteredFiles = files.filter((f) => {
    const matchesFilter =
      filter === 'all' ||
      (filter === 'video' && f.is_video) ||
      (filter === 'audio' && f.is_audio);
    const matchesSearch = f.name.toLowerCase().includes(search.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const toggleSelectFile = (name) => {
    setSelectedNames((prev) =>
      prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
    );
  };

  const toggleSelectAllFiltered = () => {
    const visibleNames = filteredFiles.map((f) => f.name);
    const allSelected =
      visibleNames.length > 0 && visibleNames.every((name) => selectedNames.includes(name));
    if (allSelected) {
      setSelectedNames((prev) => prev.filter((name) => !visibleNames.includes(name)));
    } else {
      setSelectedNames((prev) => Array.from(new Set([...prev, ...visibleNames])));
    }
  };

  const handleDownloadSelectedZip = async () => {
    if (selectedNames.length === 0) return;
    setZipLoading(true);
    setError(null);
    try {
      await downloadZipArchive(API_BASE, selectedNames, 'MediaVault_Library');
    } catch (err) {
      setError(err.message);
    } finally {
      setZipLoading(false);
    }
  };

  const formatDate = (ts) => {
    const d = new Date(ts * 1000);
    return (
      d.toLocaleDateString() +
      ' ' +
      d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    );
  };

  const totalMb = files.reduce((acc, f) => acc + (f.size_mb || 0), 0).toFixed(1);

  return (
    <div className="w-full space-y-5">
      <section className="studio-panel p-5 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-accent-soft text-accent border shrink-0">
              <FolderDown className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-heading tracking-tight">
                Saved Media Library
              </h2>
              <p className="text-xs text-muted font-mono-num mt-0.5">
                {files.length} file{files.length === 1 ? '' : 's'} stored • {totalMb} MB total
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedNames.length > 0 && (
              <button
                type="button"
                disabled={zipLoading}
                onClick={handleDownloadSelectedZip}
                className="btn-primary py-2 px-4 text-xs"
              >
                {zipLoading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Bundling...</span>
                  </>
                ) : (
                  <>
                    <FolderDown className="w-3.5 h-3.5" />
                    <span>Download ZIP ({selectedNames.length})</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={fetchFiles}
              disabled={loading}
              className="btn-secondary py-2 px-4 text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-col md:flex-row gap-3 mb-5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved files..."
              className="input-studio py-2.5 pl-10 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl bg-[var(--input-bg)] border border-subtle p-1">
              <button
                type="button"
                onClick={() => setFilter('all')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  filter === 'all' ? 'bg-accent-soft text-heading' : 'text-muted hover:text-heading'
                }`}
              >
                All ({files.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('video')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  filter === 'video' ? 'bg-accent-soft text-heading' : 'text-muted hover:text-heading'
                }`}
              >
                Videos ({files.filter((f) => f.is_video).length})
              </button>
              <button
                type="button"
                onClick={() => setFilter('audio')}
                className={`py-1.5 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  filter === 'audio' ? 'bg-accent-soft text-heading' : 'text-muted hover:text-heading'
                }`}
              >
                Audio ({files.filter((f) => f.is_audio).length})
              </button>
            </div>

            {filteredFiles.length > 0 && (
              <button
                type="button"
                onClick={toggleSelectAllFiltered}
                className="btn-secondary py-2 px-3 text-xs"
              >
                {filteredFiles.every((f) => selectedNames.includes(f.name)) ? (
                  <>
                    <CheckSquare className="w-3.5 h-3.5 text-accent" />
                    <span>Clear</span>
                  </>
                ) : (
                  <>
                    <Square className="w-3.5 h-3.5 text-muted" />
                    <span>Select All</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-5 p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 flex items-center gap-2.5 text-xs sm:text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Inline Media Preview Player */}
        {activeMedia && (
          <div className="mb-6 studio-card p-4 border-strong space-y-3 animate-fadeIn">
            <div className="flex items-center justify-between gap-3">
              <h4 className="text-sm font-semibold text-heading truncate flex items-center gap-2">
                {activeMedia.is_video ? (
                  <Video className="w-4 h-4 text-accent shrink-0" />
                ) : (
                  <Music className="w-4 h-4 text-accent shrink-0" />
                )}
                <span className="truncate">{activeMedia.name}</span>
              </h4>
              <button
                type="button"
                onClick={() => setActiveMedia(null)}
                className="btn-secondary py-1 px-2.5 text-xs shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>

            {activeMedia.is_video ? (
              <video
                src={`${API_BASE}/api/files/download/${encodeURIComponent(activeMedia.name)}`}
                controls
                autoPlay
                className="w-full max-h-[420px] rounded-xl bg-black border border-subtle"
              />
            ) : (
              <audio
                src={`${API_BASE}/api/files/download/${encodeURIComponent(activeMedia.name)}`}
                controls
                autoPlay
                className="w-full mt-1"
              />
            )}
          </div>
        )}

        {/* File Rows */}
        {filteredFiles.length === 0 ? (
          <div className="py-14 text-center space-y-2.5 studio-card">
            <HardDrive className="w-10 h-10 mx-auto text-muted opacity-70" />
            <p className="text-sm font-semibold text-heading">No media files found</p>
            <p className="text-xs text-muted">
              Completed extractions from Single, Playlist, or Bulk queues appear here automatically.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
            {filteredFiles.map((file) => {
              const isSelected = selectedNames.includes(file.name);
              const isConfirmingDelete = confirmDeleteName === file.name;
              return (
                <div
                  key={file.name}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 p-3.5 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-accent-soft border-strong'
                      : 'bg-subtle border-subtle hover:border-strong'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => toggleSelectFile(file.name)}
                      className="text-muted hover:text-heading shrink-0 cursor-pointer"
                      aria-label={`Select ${file.name}`}
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-accent" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>

                    <div className="p-2.5 rounded-xl bg-accent-soft text-accent border shrink-0">
                      {file.is_video ? (
                        <Video className="w-4 h-4" />
                      ) : file.is_audio ? (
                        <Music className="w-4 h-4" />
                      ) : (
                        <FileText className="w-4 h-4" />
                      )}
                    </div>

                    <div className="min-w-0">
                      <h4 className="text-sm font-semibold text-heading truncate">{file.name}</h4>
                      <div className="flex items-center gap-2.5 text-xs text-muted font-mono-num mt-0.5">
                        <span className="font-semibold text-accent">{file.size_mb} MB</span>
                        <span>•</span>
                        <span>{formatDate(file.created_at)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
                    {(file.is_video || file.is_audio) && (
                      <button
                        type="button"
                        onClick={() => setActiveMedia(file)}
                        className="btn-secondary py-1.5 px-3 text-xs"
                      >
                        <Play className="w-3.5 h-3.5 text-emerald-500 fill-emerald-500" />
                        <span>Play</span>
                      </button>
                    )}

                    <a
                      href={`${API_BASE}/api/files/download/${encodeURIComponent(file.name)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="btn-primary py-1.5 px-3 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </a>

                    {isConfirmingDelete ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleDelete(file.name)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteName(null)}
                          className="btn-secondary py-1.5 px-2 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteName(file.name)}
                        className="p-2 rounded-xl bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 border border-rose-500/25 transition-colors cursor-pointer"
                        title="Delete file"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
