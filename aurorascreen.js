// aurorascreen.js - Nuvio provider for aurorascreen.mov
// Uses the real /venus source-list endpoint

var VENUS_ENDPOINT = "https://stream.aurorascreen.org/venus";
var JSEG_PROXY = "https://stream.aurorascreen.org/jseg?url=";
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

function fetchText(url) {
  return fetch(url, { headers: HEADERS }).then(function (res) {
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.text();
  });
}

function fetchJSON(url) {
  return fetch(url, { headers: HEADERS }).then(function (res) {
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  });
}

// Get movie/TV title and year so we can call the /venus endpoint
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

// Build the /venus URL with the required parameters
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

// Scan any JSON or text for playable stream URLs
function scanForStreams(node, found, seen, depth) {
  depth = depth || 0;
  if (!node || depth > 10) return;

  if (Array.isArray(node)) {
    for (var i = 0; i < node.length; i++) {
      scanForStreams(node[i], found, seen, depth + 1);
    }
    return;
  }

  if (typeof node === "string") {
    var str = node.trim();
    // Check if it's a URL or contains one
    if (str.indexOf("http") === 0 || str.indexOf("https") === 0 || str.indexOf("/jseg") === 0) {
      addStreamUrl(str, found, seen);
    } else if (str.indexOf("http") !== -1) {
      // Extract URLs from strings that might contain HTML or mixed text
      var matches = str.match(/https?:\/\/[^\s"']+/g);
      if (matches) {
        for (var m = 0; m < matches.length; m++) {
          addStreamUrl(matches[m], found, seen);
        }
      }
    }
    return;
  }

  if (typeof node !== "object") return;

  // Common fields that might directly hold the stream URL
  var direct = node.stream_url || node.url || node.file || node.src || node.link || node.playlist || node.source;
  if (typeof direct === "string") {
    addStreamUrl(direct, found, seen);
  }

  // Recursively scan all keys
  for (var key in node) {
    if (Object.prototype.hasOwnProperty.call(node, key)) {
      scanForStreams(node[key], found, seen, depth + 1);
    }
  }
}

// Normalize a URL: wrap direct CDN links with the jseg proxy if needed
function addStreamUrl(rawUrl, found, seen) {
  var url = rawUrl.trim();
  if (!url) return;

  // Make relative URLs absolute
  if (url.indexOf("/") === 0) {
    url = "https://stream.aurorascreen.org" + url;
  }

  // Only keep playable video URLs
  if (!/\.(m3u8|mp4)(\?|$)/i.test(url) && url.indexOf("/jseg?url=") === -1) {
    return;
  }

  // If it's a direct CDN link (not already proxied), wrap it with jseg
  if (url.indexOf("http") === 0 && url.indexOf("stream.aurorascreen.org/jseg") === -1) {
    url = JSEG_PROXY + encodeURIComponent(url);
  }

  // Avoid duplicates
  if (seen[url]) return;
  seen[url] = true;

  found.push({
    url: url,
    quality: "Auto",
    provider: "AuroraScreen"
  });
}

// Try to decode base64 if the response is encoded
function tryDecodeBase64(text) {
  var cleaned = text.replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/=_-]+$/.test(cleaned)) return null;
  try {
    var decoded = atob(cleaned.replace(/-/g, "+").replace(/_/g, "/"));
    return decoded;
  } catch (e) {
    return null;
  }
}

function getStreams(tmdbId, mediaType, season, episode) {
  var s = Number(season) || 1;
  var e = Number(episode) || 1;

  console.log("[AuroraScreen] getStreams", tmdbId, mediaType, s, e);

  return getMetadata(tmdbId, mediaType)
    .then(function (meta) {
      console.log("[AuroraScreen] Metadata:", meta.title, meta.year);
      var venusUrl = buildVenusUrl(tmdbId, meta.title, meta.year, mediaType, s, e);
      console.log("[AuroraScreen] Fetching:", venusUrl);

      return fetchText(venusUrl).then(function (text) {
        console.log("[AuroraScreen] Raw response length:", text.length);

        // Try parsing as JSON first
        var data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          // Not JSON - try base64 decode
          var decoded = tryDecodeBase64(text);
          if (decoded) {
            try {
              data = JSON.parse(decoded);
              console.log("[AuroraScreen] Decoded base64 JSON");
            } catch (e2) {
              // Still not JSON - scan the decoded text directly
              data = decoded;
            }
          } else {
            // Scan raw text for URLs
            data = text;
          }
        }

        var found = [];
        scanForStreams(data, found, {}, 0);

        if (found.length === 0) {
          console.log("[AuroraScreen] No streams found in response");
          return [];
        }

        console.log("[AuroraScreen] Found", found.length, "streams");

        return found.map(function (st) {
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
      });
    })
    .catch(function (err) {
      console.error("[AuroraScreen] Error:", err.message);
      return [];
    });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { getStreams: getStreams };
} else {
  global.getStreams = getStreams;
}