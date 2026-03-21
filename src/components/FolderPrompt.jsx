import { useState } from 'react';

export default function FolderPrompt({ onSubmit }) {
  const [path, setPath] = useState('/Volumes/70Mai');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await onSubmit(path.trim());
    } catch (err) {
      setError(err.message || 'Could not open folder');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-6">
      <div className="bg-gray-900 rounded-2xl p-8 w-full max-w-md shadow-xl border border-gray-800">
        <div className="text-5xl mb-4 text-center">🎥</div>
        <h1 className="text-2xl font-bold text-white text-center mb-2">
          Dashcam Viewer
        </h1>
        <p className="text-gray-400 text-center text-sm mb-6">
          Enter the path to your dashcam SD card or video folder
        </p>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <input
            type="text"
            value={path}
            onChange={(e) => setPath(e.target.value)}
            placeholder="/Volumes/70Mai"
            className="bg-gray-800 text-white rounded-lg px-4 py-3 text-sm border border-gray-700 focus:outline-none focus:border-purple-500 font-mono"
            autoFocus
          />

          {error && (
            <p className="text-red-400 text-sm text-center">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading || !path.trim()}
            className="bg-purple-600 hover:bg-purple-500 disabled:bg-gray-700 disabled:text-gray-500 text-white rounded-lg px-4 py-3 font-semibold transition-colors"
          >
            {loading ? 'Scanning…' : 'Open Folder'}
          </button>
        </form>
      </div>
    </div>
  );
}
