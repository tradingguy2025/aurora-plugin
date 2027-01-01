// aurorascreen.js - Final working Nuvio provider for aurorascreen.mov
// Queries "jupiter" first (confirmed working), falls back to others if needed

var STREAM_BASE = "https://stream.aurorascreen.org/";
var SITE = "https://www.aurorascreen.mov";
var META_API = "https://db.wecollege.net/3";

// Jupiter is confirmed working. Others are backups.
var SOURCES = [
  "jupiter",
  "comet",
  "echo",
  "zephyr",
  "ember",
  "vega",
  "nimbus",
  "prism",
  "flux",
  "tide",
  "venus"
];

var HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  "Referer": SITE + "/",
  "Origin": SITE
};

var STREAM_HEADERS = {
  "Referer": SITE + "/",
  "Origin": SITE,
  "User-Agent": HEADERS["User-Agent"]
};

function fetchJSON(url) {
  return fetch(url, { headers: HEADERS, credentials: "include" }).then(function (res) {
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  });
}

function getMetadata(tmdbId, mediaType) {
  var type = mediaType === "tv" ? "tv" : "movie";
  var url = META_API + "/" + type + "/" + tmdbId + "?append_to_response=external_ids&language=en";
  return fetchJSON(url).then(function (data) {
    return {
      title: data.title || data.name || "",
      year: (data.release_date || data.first_air_date || "").slice(0, 4)
    };
  });
}

function buildSourceUrl(source, tmdbId, title, year, mediaType, season, episode) {
  var url = STREAM_BASE + source +
    "?id=" + encodeURIComponent(tmdbId) +
    "&name=" + encodeURIComponent(title) +
    "&year=" + encodeURIComponent(year);

  if (mediaType === "tv") {
    url += "&season=" + (season || 1) + "&episode=" + (episode || 1);
  }
  return url;
}

function mapSubtitles(subs) {
  if (!Array.isArray(subs)) return [];
  var out = [];
  var seen = {};
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i];
    if (s && s.url && !seen[s.url]) {
      seen[s.url] = true;
      var label = s.language || s.lang || "Unknown";
      out.push({
        url: s.url,
        lang: s.lang || s.language || "en",
        label: label
      });
    }
  }
  return out;
}

function getStreams(tmdbId, mediaType, season, episode) {
  var s = Number(season) || 1;
  var e = Number(episode) || 1;

  return getMetadata(tmdbId, mediaType).then(function (meta) {
    var streams = [];
    var seenUrls = {};

    function trySource(index) {
      if (index >= SOURCES.length) {
        return streams;
      }

      var source = SOURCES[index];
      var url = buildSourceUrl(source, tmdbId, meta.title, meta.year, mediaType, s, e);

      return fetchJSON(url).then(function (data) {
        if (data && Array.isArray(data.streams)) {
          for (var i = 0; i < data.streams.length; i++) {
            var st = data.streams[i];
            if (!st || !st.url || st.url.trim() === "") continue;

            if (seenUrls[st.url]) continue;
            seenUrls[st.url] = true;

            var subs = mapSubtitles(st.subtitles);

            streams.push({
              name: "AuroraScreen",
              title: (st.source || source) + " · " + (st.quality || "Auto"),
              url: st.url,
              quality: String(st.quality || "auto"),
              subtitles: subs,
              headers: STREAM_HEADERS,
              behaviorHints: {
                notWebReady: true,
                proxyHeaders: {
                  request: STREAM_HEADERS
                }
              }
            });
          }
        }

        // If we found streams from this source, stop and return them.
        if (streams.length > 0) {
          return streams;
        }

        // Otherwise try the next source.
        return trySource(index + 1);
      }).catch(function (err) {
        console.log("[Aurora] " + source + " failed: " + err.message);
        return trySource(index + 1);
      });
    }

    return trySource(0);
  }).catch(function (err) {
    console.log("[Aurora] Fatal error: " + err.message);
    return [];
  });
}

module.exports = { getStreams: getStreams };
