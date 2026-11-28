const https = require('https');
const { translateLines } = require('./translate.js');

const API_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';

function getRunsText(runs) { return Array.isArray(runs) ? runs.map(r => r.text || '').join('') : ''; }
function parseSyncedLyrics(s) {
    const lines = [], p = /\[(\d{2,}):(\d{2})(?:\.(\d{2,3}))?\]\s*(.*)/;
    for (const l of s.split('\n')) { 
        const m = l.trim().match(p); 
        if (m) {
            let ms = 0;
            if (m[3]) ms = m[3].length === 3 ? parseInt(m[3])/1000 : parseInt(m[3])/100;
            lines.push({ time: Math.round((parseInt(m[1])*60+parseInt(m[2])+ms)*100)/100, text: m[4].trim() || '• • •' }); 
        } 
    }
    return lines;
}
function parsePlainLyrics(p) { return p.split('\n').map(t => t.trim()).filter(t => t).map(t => ({ time: -1, text: t })); }

function makeRequest(options, payload) {
    return new Promise((resolve, reject) => {
        const req = https.request(options, res => { let d=''; res.on('data', c=>d+=c); res.on('end', ()=>{ try{resolve(JSON.parse(d));}catch(e){resolve(d);} }); });
        req.on('error', reject); req.on('timeout', ()=>{ req.destroy(); reject(new Error('Timeout')); });
        if(payload) req.write(JSON.stringify(payload)); req.end();
    });
}

async function getLyrics1(videoId) {
    let title='', artist='', album='';
    try {
        const ytData = await makeRequest({
            hostname: 'music.youtube.com', path: '/youtubei/v1/next?key='+API_KEY, method: 'POST',
            headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 Chrome/120.0.0.0', 'Origin': 'https://music.youtube.com' },
            rejectUnauthorized: false, timeout: 10000
        }, { context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20240101.00.00', hl: 'en', gl: 'ID' } }, videoId });

        try { const c = ytData?.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents?.[0]?.playlistPanelVideoRenderer || {}; title=getRunsText(c.title?.runs||[]); artist=getRunsText(c.shortBylineText?.runs||c.longBylineText?.runs||[]); album=getRunsText(c.longBylineText?.runs||[]); } catch(e){}
    } catch(e) {}

    function cleanT(t){ return t.replace(/(\(.*(official|lyric|video|audio).*\)|\[.*(official|lyric|video|audio).*\]|-.*(official|lyric|video|audio).*)/gi, '').trim(); }
    function cleanA(a){ return a.replace(/- Topic/gi, '').trim(); }

    let lyricsData = { type: 'none', lines: [] };
    if (title && artist) {
        try {
            const sq = encodeURIComponent(cleanT(title) + ' ' + cleanA(artist));
            const lrc = await makeRequest({
                hostname: 'lrclib.net', path: '/api/search?q=' + sq, method: 'GET',
                headers: { 'User-Agent': 'Mozilla/5.0 Chrome/120.0.0.0' },
                rejectUnauthorized: false, timeout: 6000
            }, null);
            if (Array.isArray(lrc) && lrc.length > 0) {
                let b = lrc.find(x => x.syncedLyrics) || lrc[0];
                if (b.syncedLyrics) lyricsData = { type: 'synced', lines: parseSyncedLyrics(b.syncedLyrics) };
                else if (b.plainLyrics) lyricsData = { type: 'plain', lines: parsePlainLyrics(b.plainLyrics) };
            }
        } catch (e) {}
    }

    if (lyricsData.lines && lyricsData.lines.length > 0) {
        lyricsData.lines = await translateLines(lyricsData.lines);
    }

    return { videoId, title, artist, album, lyrics: lyricsData };
}

const handler = async (req, res) => {
    if (res.setHeader) {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH, HEAD');
        res.setHeader('Access-Control-Allow-Headers', '*');
    }
    if (req.method === 'OPTIONS') { res.status(200).end(); return; }
    const videoId = (req.query.id || req.body?.id || '').trim();
    if (!videoId) { res.status(400).json({ status: false, message: 'Parameter id wajib diisi' }); return; }

    try {
        const result = await getLyrics1(videoId);
        res.status(200).json({ status: true, source: 'lrclib', result });
    } catch(e) {
        res.status(500).json({ status: false, message: e.message });
    }
};

handler.getLyrics1 = getLyrics1;
module.exports = handler;
