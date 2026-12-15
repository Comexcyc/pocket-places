package com.comexcyc.pocketplaces;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class PlaceResolver {
    private static final Pattern URL_TOKEN = Pattern.compile("https?://[^\\s<>，。]+", Pattern.CASE_INSENSITIVE);
    private static final Pattern DATA_ID = Pattern.compile("0x[0-9a-f]+(?::|%3a)0x[0-9a-f]+", Pattern.CASE_INSENSITIVE);
    private static final Pattern COORDS = Pattern.compile("@(-?\\d+\\.\\d+),(-?\\d+\\.\\d+)");
    private static final Pattern PLACE_PATH = Pattern.compile("/maps/(?:place|search)/([^/]+)");

    private PlaceResolver() {}

    static String lookup(String text, String url, String language) {
        JSONObject out = empty();
        try {
            String seed = (url != null && !url.trim().isEmpty()) ? url : (text == null ? "" : text);
            Matcher tokenMatch = URL_TOKEN.matcher(seed);
            if (!tokenMatch.find()) return out.toString();
            String token = tokenMatch.group().replaceAll("[.,;!）】]+$", "");
            JSONObject expanded = expand(token);
            fillFromUrl(out, expanded.optString("url", token));
            if (out.optString("name").isEmpty() && !expanded.optString("name").isEmpty()) {
                out.put("name", expanded.optString("name"));
            }
            if (out.optString("dataId").isEmpty() && !expanded.optString("dataId").isEmpty()) {
                out.put("dataId", expanded.optString("dataId"));
            }
            if (out.optString("coords").isEmpty() && !expanded.optString("coords").isEmpty()) {
                out.put("coords", expanded.optString("coords"));
            }
            String name = out.optString("name", "");
            String area = out.optString("area", "");
            String coords = out.optString("coords", "");
            if (name.isEmpty() || area.isEmpty()) {
                JSONObject geo = nominatim(name, coords, language == null || language.isBlank() ? "en" : language);
                if (geo != null) {
                    if (name.isEmpty()) out.put("name", geo.optString("name", ""));
                    if (area.isEmpty()) out.put("area", geo.optString("area", ""));
                    if (out.optString("category").isEmpty()) out.put("category", geo.optString("category", ""));
                    if (out.optString("source").isEmpty()) out.put("source", "nominatim");
                }
            }
            out.remove("coords");
            if (out.optString("source").isEmpty() && !out.optString("url").isEmpty()) out.put("source", "url");
        } catch (Exception ignored) {}
        return out.toString();
    }

    private static JSONObject empty() {
        try {
            return new JSONObject()
                .put("url", "").put("name", "").put("area", "")
                .put("category", "").put("dataId", "").put("source", "").put("coords", "")
                .put("rating", 0).put("intro", "").put("reviews", new JSONArray());
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static boolean mapsHostOk(String host, String path) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        if ("maps.app.goo.gl".equals(h)) return true;
        if ("goo.gl".equals(h) && path != null && path.startsWith("/maps/")) return true;
        boolean google = h.matches("(?:(?:www|maps)\\.)?google\\.(?:com|[a-z]{2}|co\\.[a-z]{2}|com\\.[a-z]{2})");
        return google && (h.startsWith("maps.") || (path != null && (path.equals("/maps") || path.startsWith("/maps/"))));
    }

    private static boolean isShort(URI uri) {
        String h = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        String path = uri.getPath() == null ? "" : uri.getPath();
        return "maps.app.goo.gl".equals(h) || ("goo.gl".equals(h) && path.startsWith("/maps/"));
    }

    private static String scrubTitle(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("(?i)\\s*[-–—|·•]\\s*Google Maps\\s*$", "").trim();
    }

    private static JSONObject hintsFromHtml(String html) throws Exception {
        JSONObject out = new JSONObject().put("url", "").put("name", "").put("dataId", "").put("coords", "");
        if (html == null || html.isEmpty()) return out;
        Matcher og = Pattern.compile("(?is)property=[\"']og:title[\"'][^>]*content=[\"']([^\"']+)[\"']|content=[\"']([^\"']+)[\"'][^>]*property=[\"']og:title[\"']").matcher(html);
        if (og.find()) {
            String title = og.group(1) != null ? og.group(1) : og.group(2);
            out.put("name", scrubTitle(title));
        }
        if (out.optString("name").isEmpty()) {
            Matcher title = Pattern.compile("(?is)<title[^>]*>([^<]+)</title>").matcher(html);
            if (title.find()) out.put("name", scrubTitle(title.group(1)));
        }
        Matcher id = DATA_ID.matcher(html);
        if (id.find()) out.put("dataId", id.group().replaceAll("(?i)%3a", ":"));
        Matcher coords = COORDS.matcher(html);
        if (coords.find()) out.put("coords", coords.group(1) + "," + coords.group(2));
        Matcher refresh = Pattern.compile("(?i)url=([^\"'>\\s]+)").matcher(html);
        if (refresh.find()) {
            try {
                out.put("url", URLDecoder.decode(refresh.group(1).replace("&amp;", "&"), StandardCharsets.UTF_8));
            } catch (Exception ignored) {
                out.put("url", refresh.group(1));
            }
        }
        return out;
    }

    private static JSONObject expand(String raw) throws Exception {
        JSONObject out = new JSONObject().put("url", raw).put("name", "").put("dataId", "").put("coords", "");
        URI current = URI.create(raw);
        if (!mapsHostOk(current.getHost(), current.getPath())) return out;
        if (!isShort(current)) {
            JSONObject details = empty();
            fillFromUrl(details, raw);
            return new JSONObject()
                .put("url", raw)
                .put("name", details.optString("name"))
                .put("dataId", details.optString("dataId"))
                .put("coords", details.optString("coords"));
        }
        HttpURLConnection conn = (HttpURLConnection) new URL(raw).openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setRequestMethod("GET");
        conn.setRequestProperty("User-Agent", "PocketPlaces/0.1");
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(5000);
        try {
            conn.connect();
            StringBuilder body = new StringBuilder();
            try (java.io.InputStream in = conn.getInputStream()) {
                byte[] buf = new byte[4096];
                int n, total = 0;
                while ((n = in.read(buf)) >= 0 && total < 180_000) {
                    int keep = Math.min(n, 180_000 - total);
                    body.append(new String(buf, 0, keep, StandardCharsets.UTF_8));
                    total += keep;
                }
            } catch (Exception ignored) {}
            JSONObject hints = hintsFromHtml(body.toString());
            URL finalUrl = conn.getURL();
            String finalStr = raw;
            if (mapsHostOk(finalUrl.getHost(), finalUrl.getPath())) finalStr = finalUrl.toString();
            if (!hints.optString("url").isEmpty()) {
                try {
                    URI next = URI.create(hints.optString("url"));
                    if (mapsHostOk(next.getHost(), next.getPath())) finalStr = next.toString();
                } catch (Exception ignored) {}
            }
            out.put("url", finalStr);
            JSONObject details = empty();
            fillFromUrl(details, finalStr);
            out.put("name", details.optString("name").isEmpty() ? hints.optString("name") : details.optString("name"));
            out.put("dataId", details.optString("dataId").isEmpty() ? hints.optString("dataId") : details.optString("dataId"));
            out.put("coords", details.optString("coords").isEmpty() ? hints.optString("coords") : details.optString("coords"));
            return out;
        } finally {
            conn.disconnect();
        }
    }

    private static void fillFromUrl(JSONObject out, String raw) throws Exception {
        URI u = URI.create(raw);
        if (!mapsHostOk(u.getHost(), u.getPath())) return;
        out.put("url", raw);
        String path = u.getPath() == null ? "" : u.getPath();
        Matcher place = PLACE_PATH.matcher(path);
        String name = "";
        if (place.find()) {
            name = URLDecoder.decode(place.group(1).replace('+', ' '), StandardCharsets.UTF_8);
            if (name.matches("^(@|[-+]?\\d+\\.\\d+,|place_id:).*")) name = "";
            int at = name.indexOf('@');
            if (at >= 0) name = name.substring(0, at);
            name = name.trim();
        }
        if (name.isEmpty() && u.getQuery() != null) {
            for (String part : u.getQuery().split("&")) {
                int eq = part.indexOf('=');
                if (eq < 0) continue;
                String key = part.substring(0, eq);
                if ("query".equals(key) || "q".equals(key)) {
                    name = URLDecoder.decode(part.substring(eq + 1), StandardCharsets.UTF_8);
                    break;
                }
            }
        }
        out.put("name", name);
        if (!name.isEmpty()) out.put("source", "url");
        Matcher id = DATA_ID.matcher(raw);
        if (id.find()) out.put("dataId", id.group().replaceAll("(?i)%3a", ":"));
        Matcher coords = COORDS.matcher(path);
        if (coords.find()) out.put("coords", coords.group(1) + "," + coords.group(2));
    }

    private static JSONObject nominatim(String name, String coords, String language) throws Exception {
        if (name != null && !name.trim().isEmpty()) {
            String endpoint = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
                URLEncoder.encode(name, StandardCharsets.UTF_8) + "&accept-language=" +
                URLEncoder.encode(language, StandardCharsets.UTF_8);
            if (coords != null && coords.matches("^-?\\d+\\.\\d+,-?\\d+\\.\\d+$")) {
                String[] parts = coords.split(",");
                double lat = Double.parseDouble(parts[0]);
                double lon = Double.parseDouble(parts[1]);
                endpoint += "&viewbox=" + URLEncoder.encode(
                    (lon - 0.02) + "," + (lat + 0.02) + "," + (lon + 0.02) + "," + (lat - 0.02),
                    StandardCharsets.UTF_8) + "&bounded=0";
            }
            JSONObject hit = nominatimRequest(endpoint, true);
            if (hit != null) {
                return new JSONObject()
                    .put("name", hit.optString("name", name))
                    .put("area", hit.optString("display_name", ""))
                    .put("category", hit.optString("type", hit.optString("class", "")));
            }
        }
        if (coords == null || !coords.matches("^-?\\d+\\.\\d+,-?\\d+\\.\\d+$")) return null;
        String[] parts = coords.split(",");
        String endpoint = "https://nominatim.openstreetmap.org/reverse?format=json&lat=" +
            URLEncoder.encode(parts[0], StandardCharsets.UTF_8) + "&lon=" +
            URLEncoder.encode(parts[1], StandardCharsets.UTF_8) + "&accept-language=" +
            URLEncoder.encode(language, StandardCharsets.UTF_8);
        JSONObject hit = nominatimRequest(endpoint, false);
        if (hit == null) return null;
        String area = hit.optString("display_name", "");
        if (area.isEmpty()) return null;
        return new JSONObject()
            .put("name", hit.optString("name", ""))
            .put("area", area)
            .put("category", hit.optString("type", hit.optString("class", "")));
    }

    private static JSONObject nominatimRequest(String endpoint, boolean expectArray) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(endpoint).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("User-Agent", "PocketPlaces/0.1");
        conn.setRequestProperty("Accept", "application/json");
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(5000);
        try {
            if (conn.getResponseCode() != 200) return null;
            String body = readBody(conn);
            if (expectArray || body.trim().startsWith("[")) {
                JSONArray arr = new JSONArray(body);
                return arr.length() == 0 ? null : arr.getJSONObject(0);
            }
            return new JSONObject(body);
        } finally {
            conn.disconnect();
        }
    }

    private static String readBody(HttpURLConnection conn) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line);
                if (sb.length() > 100_000) break;
            }
        }
        return sb.toString();
    }
}
