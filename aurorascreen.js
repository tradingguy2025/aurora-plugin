// DEBUG version - shows what /venus actually returns or why it fails

var VENUS = "https://stream.aurorascreen.org/venus";
var META_API = "https://db.wecollege.net/3";

var HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Accept-Language": "en-US,en;q=0.9",
  "Referer": "https://www.aurorascreen.mov/",
  "Origin": "https://www.aurorascreen.mov"
};

function debugStream(title, url) {
  return [{
    name: "Aurora DEBUG",
    title: title,
    url: url || "https://example.com/debug",
    quality: "DEBUG"
  }];
}

function getStreams(tmdbId, mediaType, season, episode) {
  var type = mediaType === "tv" ? "tv" : "movie";

  return fetch(META_API + "/" + type + "/" + tmdbId + "?append_to_response=external_ids&language=en", { headers: HEADERS })
    .then(function (r) {
      if (!r.ok) throw new Error("META HTTP " + r.status);
      return r.json();
    })
    .then(function (meta) {
      var title = meta.title || meta.name || "";
      var year = (meta.release_date || meta.first_air_date || "").slice(0, 4);

      var url = VENUS + "?id=" + encodeURIComponent(tmdbId) +
        "&name=" + encodeURIComponent(title) +
        "&year=" + encodeURIComponent(year) +
        (type === "tv" ? "&season=" + (season || 1) + "&episode=" + (episode || 1) : "");

      return fetch(url, { headers: HEADERS, credentials: "include" })
        .then(function (res) {
          return res.text().then(function (text) {
            if (!res.ok) {
              return debugStream("HTTP " + res.status + " | " + text.slice(0, 60));
            }
            // Show the first 100 characters so we can see if it is JSON or encrypted.
            return debugStream("OK | " + text.slice(0, 100));
          });
        });
    })
    .catch(function (err) {
      return debugStream("FETCH ERROR | " + err.message);
    });
}

module.exports = { getStreams: getStreams };
