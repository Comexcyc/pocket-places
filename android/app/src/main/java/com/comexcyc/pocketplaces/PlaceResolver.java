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
            String expanded = expand(token);
            fillFromUrl(out, expanded);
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
                .put("category", "").put("dataId", "").put("source", "").put("coords", "");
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

    private static String expand(String raw) throws Exception {
        URI current = URI.create(raw);
        if (!mapsHostOk(current.getHost(), current.getPath())) return raw;
        if (!isShort(current)) return raw;
        HttpURLConnection conn = (HttpURLConnection) new URL(raw).openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setRequestMethod("GET");
        conn.setRequestProperty("User-Agent", "PocketPlaces/0.1");
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(5000);
        try {
            conn.connect();
            // Drain a little so redirects settle, but never block the UI bridge on a huge body.
            try (java.io.InputStream in = conn.getInputStream()) {
                byte[] buf = new byte[2048];
                int n, total = 0;
                while ((n = in.read(buf)) >= 0 && (total += n) < 8192) { /* discard */ }
            } catch (Exception ignored) {}
            URL finalUrl = conn.getURL();
            if (mapsHostOk(finalUrl.getHost(), finalUrl.getPath())) return finalUrl.toString();
            return raw;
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
        String endpoint;
        if (coords != null && coords.matches("^-?\\d+\\.\\d+,-?\\d+\\.\\d+$")) {
            String[] parts = coords.split(",");
            endpoint = "https://nominatim.openstreetmap.org/reverse?format=json&lat=" +
                URLEncoder.encode(parts[0], StandardCharsets.UTF_8) + "&lon=" +
                URLEncoder.encode(parts[1], StandardCharsets.UTF_8) + "&accept-language=" +
                URLEncoder.encode(language, StandardCharsets.UTF_8);
        } else if (name != null && !name.trim().isEmpty()) {
            endpoint = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
                URLEncoder.encode(name, StandardCharsets.UTF_8) + "&accept-language=" +
                URLEncoder.encode(language, StandardCharsets.UTF_8);
        } else {
            return null;
        }
        HttpURLConnection conn = (HttpURLConnection) new URL(endpoint).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("User-Agent", "PocketPlaces/0.1");
        conn.setRequestProperty("Accept", "application/json");
        conn.setConnectTimeout(5000);
        conn.setReadTimeout(5000);
        try {
            if (conn.getResponseCode() != 200) return null;
            String body = readBody(conn);
            if (body.trim().startsWith("[")) {
                JSONArray arr = new JSONArray(body);
                if (arr.length() == 0) return null;
                JSONObject hit = arr.getJSONObject(0);
                return new JSONObject()
                    .put("name", hit.optString("name", name))
                    .put("area", hit.optString("display_name", ""))
                    .put("category", hit.optString("type", hit.optString("class", "")));
            }
            JSONObject hit = new JSONObject(body);
            String area = hit.optString("display_name", "");
            if (area.isEmpty()) return null;
            return new JSONObject()
                .put("name", hit.optString("name", ""))
                .put("area", area)
                .put("category", hit.optString("type", hit.optString("class", "")));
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
