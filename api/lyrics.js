const { getLyrics1 } = require('./lyrics1.js');
const { getLyrics2 } = require('./lyrics2.js');

module.exports = async (req, res) => {
    if (res.setHeader) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH, HEAD');
        res.setHeader('Access-Control-Allow-Headers', '*');
    }
    if (req.method === 'OPTIONS') { res.status(200).end(); return; }
    if (req.method !== 'GET') { res.status(405).json({ status: false, message: 'Method not allowed' }); return; }
    const videoId = (req.query.id || '').trim();
    if (!videoId) { res.status(400).json({ status: false, message: 'Parameter id wajib diisi' }); return; }

    try {
        // Start both LRCLIB (lyrics1) and Transcribe (lyrics2) concurrently at the exact same moment
        const p1 = getLyrics1(videoId).catch(() => null);
        const p2 = getLyrics2(videoId).catch(() => null);

        // Check lyrics1 first (fastest)
        const data1 = await p1;
        if (data1 && data1.lyrics && data1.lyrics.lines && data1.lyrics.lines.length > 0) {
            // Return lyrics1 immediately without waiting for lyrics2!
            res.status(200).json({
                status: true,
                input: { id: videoId },
                result: {
                    videoId,
                    title: data1.title || '',
                    artist: data1.artist || '',
                    album: data1.album || '',
                    source: 'lyrics1',
                    lyrics: data1.lyrics
                }
            });
            return;
        }

        // If lyrics1 has no lyrics or failed, await lyrics2 (which was already running in parallel)
        const data2 = await p2;
        if (data2 && data2.lyrics && data2.lyrics.lines && data2.lyrics.lines.length > 0) {
            res.status(200).json({
                status: true,
                input: { id: videoId },
                result: {
                    videoId,
                    title: data2.title || data1?.title || '',
                    artist: data2.artist || data1?.artist || '',
                    album: data1?.album || '',
                    source: 'lyrics2',
                    lyrics: data2.lyrics
                }
            });
            return;
        }

        // Fallback when no lyrics found in both
        res.status(200).json({
            status: true,
            input: { id: videoId },
            result: {
                videoId,
                title: data1?.title || '',
                artist: data1?.artist || '',
                album: data1?.album || '',
                source: 'none',
                lyrics: { type: 'none', lines: [] }
            }
        });
    } catch(e) {
        res.status(500).json({ status: false, message: 'Gagal: ' + e.message });
    }
};

