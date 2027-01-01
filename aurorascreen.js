// aurorascreen.js - Reads real /venus JSON structure (streams + subtitles)

var VENUS_ENDPOINT = "https://stream.aurorascreen.org/venus";
var SITE = "https://www.aurorascreen.mov";
var META_API = "https://db.wecollege.net/3";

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

function buildVenusUrl(tmdbId, title, year, mediaType, season, episode) {
  var url = VENUS_ENDPOINT +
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
  for (var i = 0; i < subs.length; i++) {
    var s = subs[i];
    if (s && s.url) {
      out.push({
        url: s.url,
        lang: s.language || s.name || "Unknown",
        label: s.name || s.language || "Unknown"
      });
    }
  }
  return out;
}

function getStreams(tmdbId, mediaType, season, episode) {
  var s = Number(season) || 1;
  var e = Number(episode) || 1;

  return getMetadata(tmdbId, mediaType).then(function (meta) {
    var venusUrl = buildVenusUrl(tmdbId, meta.title, meta.year, mediaType, s, e);

    return fetchJSON(venusUrl).then(function (data) {
      var out = [];

      if (data && Array.isArray(data.streams)) {
        for (var i = 0; i < data.streams.length; i++) {
          var st = data.streams[i];
          if (!st) continue;

          if (st.url && st.url.trim() !== "") {
            out.push({
              name: "AuroraScreen",
              title: (st.source || "Aurora") + " · " + (st.quality || "Auto"),
              url: st.url,
              quality: String(st.quality || "auto"),
              subtitles: mapSubtitles(st.subtitles),
              headers: STREAM_HEADERS,
              behaviorHints: {
                notWebReady: true,
                proxyHeaders: { request: STREAM_HEADERS }
              }
            });
          } else if (st.streamUnavailable) {
            // Show the server error as a debug item so you can see why it failed
            out.push({
              name: "Aurora DEBUG",
              title: "Unavailable: " + st.streamUnavailable,
              url: "https://example.com/debug",
              quality: "DEBUG"
            });
          }
        }
      }

      return out;
    });
  }).catch(function (err) {
    return [{
      name: "Aurora DEBUG",
      title: "Error: " + err.message,
      url: "https://example.com/debug",
      quality: "DEBUG"
    }];
  });
}

module.exports = { getStreams: getStreams };
