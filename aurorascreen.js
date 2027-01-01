// aurorascreen.js - Final AuroraScreen provider with rich quality & subtitle details

var STREAM_BASE = "https://stream.aurorascreen.org/";
var SITE = "https://www.aurorascreen.mov";
var META_API = "https://db.wecollege.net/3";

// Jupiter is confirmed working. Others are backups if Jupiter fails.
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

// Turn "2160p" into a nicer label
function prettyQuality(q) {
  var s = String(q || "").toLowerCase();
  if (s.indexOf("2160") !== -1 || s.indexOf("4k") !== -1) return "2160p (4K)";
  if (s.indexOf("1080") !== -1) return "1080p (Full HD)";
  if (s.indexOf("720") !== -1) return "720p (HD)";
  if (s.indexOf("480") !== -1) return "480p (SD)";
  if (s.indexOf("360") !== -1) return "360p";
  return q || "Auto";
}

// Convert "2160p (4K)" to number 2160 so we can sort
function qualityNumber(q) {
  var m = /(\d{3,4})/.exec(String(q || ""));
  if (m) return parseInt(m[1], 10);
  if (/4k|uhd/i.test(String(q))) return 2160;
  return 0;
}

// Count subtitles + check if English exists
function analyzeSubtitles(subs) {
  var list = [];
  var seen = {};
  var english = false;

  if (Array.isArray(subs)) {
    for (var i = 0; i < subs.length; i++) {
      var s = subs[i];
      if (!s || !s.url) continue;
      if (seen[s.url]) continue;
      seen[s.url] = true;

      var langCode = s.lang || s.language || "unknown";
      var label = s.name || s.language || s.lang || "Unknown";

      if (/eng|english/i.test(langCode) || /eng|english/i.test(label)) {
        english = true;
      }

      list.push({
        url: s.url,
        lang: langCode,
        label: label
      });
    }
  }

  return {
    list: list,
    count: list.length,
    hasEnglish: english
  };
}

function getStreams(tmdbId, mediaType, season, episode) {
  var s = Number(season) || 1;
  var e = Number(episode) || 1;

  return getMetadata(tmdbId, mediaType).then(function (meta) {
    var streams = [];
    var seenUrls = {};

    function trySource(index) {
      if (index >= SOURCES.length) {
        return finalizeStreams(streams);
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

            var subInfo = analyzeSubtitles(st.subtitles);
            var rawQuality = st.quality || "Auto";
            var niceQuality = prettyQuality(rawQuality);
            var serverName = st.source || source;

            var subText = subInfo.count > 0
              ? subInfo.count + " subs" + (subInfo.hasEnglish ? " (EN✓)" : "")
              : "no subs";

            var titleLine =
              serverName + " · " + niceQuality + " · " +
              (st.type || "HLS").toUpperCase() + " · " + subText;

            var descLine =
              "Server: " + serverName +
              " | Type: " + (st.type || "HLS").toUpperCase() +
              " | Relay: Aurora" +
              " | Subtitles: " + subInfo.count +
              (subInfo.hasEnglish ? " (English included)" : "");

            streams.push({
              name: "AuroraScreen",
              title: titleLine,
              description: descLine,
              url: st.url,
              quality: niceQuality, // shown in Nuvio quality badge
              subtitles: subInfo.list,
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

        // If we already got streams from Jupiter, no need to hammer other servers.
        if (streams.length > 0) {
          return finalizeStreams(streams);
        }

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

// Sort highest quality first
function finalizeStreams(streams) {
  streams.sort(function (a, b) {
    return qualityNumber(b.quality) - qualityNumber(a.quality);
  });
  return streams;
}

module.exports = { getStreams: getStreams };
