// aurorascreen.js - Final Nuvio provider for aurorascreen.mov
// Uses /venus JSON endpoint and extracts real .m3u8/.mp4 streams

var VENUS_ENDPOINT = "https://stream.aurorascreen.org/venus";
var JSEG_PROXY = "https://stream.aurorascreen.org/jseg?url=";
var SITE = "https://www.aurorascreen.mov";
var META_API = "https://db.wecollege.net/3";

// If direct CDN links fail with 403, set this to true to route through jseg.
var USE_JSEG_PROXY = false;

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
  return fetch(url, { headers: HEADERS, credentials: "include" })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
}

function fetchText(url) {
  return fetch(url, { headers: HEADERS, credentials: "include" })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.text();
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

// Recursively find any stream URL inside the JSON
function extractStreams(node, found, seen, depth) {
  depth = depth || 0;
  if (!node || depth > 12) return;

  if (Array.isArray(node)) {
    for (var i = 0; i < node.length; i++) {
      extractStreams(node[i], found, seen, depth + 1);
    }
    return;
  }

  if (typeof node === "string") {
    var s = node.trim();
    if (s.indexOf("http") === 0 && /\.(m3u8|mp4)(\?|$)/i.test(s)) {
      addStream(s, "auto", found, seen);
    } else if (s.indexOf("http") !== -1) {
      var matches = s.match(/https?:\/\/[^\s"']+\.(m3u8|mp4)[^\s"']*/gi);
      if (matches) {
        for (var m = 0; m < matches.length; m++) {
          addStream(matches[m], "auto", found, seen);
        }
      }
    }
    return;
  }

  if (typeof node !== "object") return;

  // Common direct fields
  var direct = node.stream_url || node.url || node.file || node.src || node.link || node.playlist || node.source;
  if (typeof direct === "string") {
    addStream(direct, node.quality || node.label || node.resolution || "auto", found, seen);
  }

  // Recurse through all keys
  for (var key in node) {
    if (Object.prototype.hasOwnProperty.call(node, key)) {
      extractStreams(node[key], found, seen, depth + 1);
    }
  }
}

function addStream(rawUrl, quality, found, seen) {
  if (!rawUrl || typeof rawUrl !== "string") return;
  var url = rawUrl.trim();
  if (!url) return;

  // Make relative URLs absolute
  if (url.indexOf("/") === 0) {
    url = "https://stream.aurorascreen.org" + url;
  }

  // Must be a playable video URL
  if (!/\.(m3u8|mp4)(\?|$)/i.test(url)) return;

  // Avoid duplicates
  if (seen[url]) return;
  seen[url] = true;

  // Optionally wrap through jseg proxy
  var finalUrl = url;
  if (USE_JSEG_PROXY && url.indexOf("stream.aurorascreen.org/jseg") === -1) {
    finalUrl = JSEG_PROXY + encodeURIComponent(url);
  }

  found.push({
    url: finalUrl,
    quality: String(quality || "auto"),
    provider: "AuroraScreen"
  });
}

function getStreams(tmdbId, mediaType, season, episode) {
  var s = Number(season) || 1;
  var e = Number(episode) || 1;

  return getMetadata(tmdbId, mediaType)
    .then(function (meta) {
      var venusUrl = buildVenusUrl(tmdbId, meta.title, meta.year, mediaType, s, e);
      return fetchText(venusUrl).then(function (text) {
        var data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          // If not valid JSON, scan raw text for m3u8/mp4 links
          var foundRaw = [];
          var matches = text.match(/https?:\/\/[^\s"']+\.(m3u8|mp4)[^\s"']*/gi);
          if (matches) {
            var seenRaw = {};
            for (var i = 0; i < matches.length; i++) {
              addStream(matches[i], "auto", foundRaw, seenRaw);
            }
          }
          return foundRaw;
        }

        var found = [];
        var seen = {};
        extractStreams(data, found, seen, 0);
        return found;
      });
    })
    .then(function (streams) {
      if (!streams || streams.length === 0) {
        console.log("[AuroraScreen] No streams found");
        return [];
      }

      console.log("[AuroraScreen] Found " + streams.length + " streams");

      return streams.map(function (st) {
        return {
          name: "AuroraScreen",
          title: st.provider + " · " + st.quality,
          url: st.url,
          quality: String(st.quality),
          headers: STREAM_HEADERS,
          behaviorHints: {
            notWebReady: true,
            proxyHeaders: {
              request: STREAM_HEADERS
            }
          }
        };
      });
    })
    .catch(function (err) {
      console.error("[AuroraScreen] Error:", err.message);
      return [];
    });
}

module.exports = { getStreams: getStreams };
