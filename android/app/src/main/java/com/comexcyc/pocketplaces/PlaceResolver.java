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

    static String onlineReviews(String dataId, String name, String area, String language) {
        JSONObject out = new JSONObject();
        try {
            out.put("reviews", new JSONArray());
            out.put("tripadvisor", new JSONArray());
            out.put("yelp", new JSONArray());
            out.put("dataId", "");
            String serpKey = BuildConfig.SERPAPI_KEY == null ? "" : BuildConfig.SERPAPI_KEY.trim();
            String lang = (language == null || language.isBlank()) ? "en" : language.split("-")[0];
            if (serpKey.isEmpty() || serpKey.contains("paste-your")) {
                JSONObject proxied = proxyReviews(dataId, name, area, lang);
                return proxied == null ? out.toString() : proxied.toString();
            }
            String resolvedId = dataId == null ? "" : dataId.replaceAll("(?i)%3a", ":");
            if (!resolvedId.matches("(?i)0x[0-9a-f]+:0x[0-9a-f]+")
                && name != null && !name.trim().isEmpty()) {
                String query = (area == null || area.isBlank()) ? name.trim() : (name.trim() + " " + area.trim());
                JSONObject hit = serpMaps(query, lang, serpKey, "");
                String hitId = hit == null ? "" : hit.optString("dataId", "");
                if (hitId.matches("(?i)0x[0-9a-f]+:0x[0-9a-f]+")) resolvedId = hitId;
            }
            if (resolvedId.matches("(?i)0x[0-9a-f]+:0x[0-9a-f]+")) {
                out.put("reviews", serpReviews(resolvedId, lang, serpKey));
            }
            out.put("tripadvisor", tripadvisorReviews(name, area, serpKey));
            out.put("yelp", yelpReviews(name, area, serpKey));
            out.put("dataId", resolvedId);
        } catch (Exception ignored) {}
        return out.toString();
    }

    private static String placeApiBase() {
        String base = BuildConfig.PLACE_API_BASE == null ? "" : BuildConfig.PLACE_API_BASE.trim();
        if (base.isEmpty() || base.contains("paste-your") || base.contains("example.com")) return "";
        return base.replaceAll("/+$", "");
    }

    static boolean hasReviewsBackend() {
        String serpKey = BuildConfig.SERPAPI_KEY == null ? "" : BuildConfig.SERPAPI_KEY.trim();
        return (!serpKey.isEmpty() && !serpKey.contains("paste-your")) || !placeApiBase().isEmpty();
    }

    private static JSONObject proxyReviews(String dataId, String name, String area, String language) {
        String base = placeApiBase();
        if (base.isEmpty()) return null;
        try {
            String query = ((name == null ? "" : name.trim()) + " " + (area == null ? "" : area.trim())).trim();
            if (query.isEmpty()) query = name == null ? "" : name.trim();
            JSONObject body = new JSONObject()
                .put("query", query)
                .put("locale", language)
                .put("dataId", dataId == null ? "" : dataId)
                .put("name", name == null ? "" : name)
                .put("area", area == null ? "" : area);
            return httpJsonPost(base + "/api/places", body);
        } catch (Exception ignored) {
            return null;
        }
    }

    static String lookup(String text, String url, String language) {
        JSONObject out = empty();
        try {
            String seed = (url != null && !url.trim().isEmpty()) ? url : (text == null ? "" : text);
            Matcher tokenMatch = URL_TOKEN.matcher(seed);
            if (!tokenMatch.find()) return out.toString();
            String token = tokenMatch.group().replaceAll("[.,;!）】]+$", "");
            JSONObject expanded = expand(token);
            fillFromUrl(out, expanded.optString("url", token));
            if (isConsentTitle(out.optString("name"))) out.put("name", "");
            if (out.optString("name").isEmpty() && !expanded.optString("name").isEmpty()
                && !isConsentTitle(expanded.optString("name"))) {
                out.put("name", expanded.optString("name"));
            }
            if (out.optString("area").isEmpty() && !expanded.optString("area").isEmpty()) {
                out.put("area", expanded.optString("area"));
            }
            if (out.optString("dataId").isEmpty() && !expanded.optString("dataId").isEmpty()) {
                out.put("dataId", expanded.optString("dataId"));
            }
            if (out.optString("coords").isEmpty() && !expanded.optString("coords").isEmpty()) {
                out.put("coords", expanded.optString("coords"));
            }
            String name = out.optString("name", "");
            String area = out.optString("area", "");
            if (isConsentTitle(name)) {
                name = "";
                out.put("name", "");
            }
            if (looksLikeMapsSlug(name) || (!name.isEmpty() && area.isEmpty())) {
                JSONObject split = splitMapsPlaceLabel(name);
                name = split.optString("name", name);
                if (area.isEmpty()) area = split.optString("area", "");
                out.put("name", name);
                out.put("area", area);
            }
            name = decodeMapsLabel(name);
            if (isConsentTitle(name)) {
                name = "";
                out.put("name", "");
            } else {
                out.put("name", name);
            }
            String coords = out.optString("coords", "");
            String lang = (language == null || language.isBlank()) ? "en" : language.split("-")[0];
            String serpKey = BuildConfig.SERPAPI_KEY == null ? "" : BuildConfig.SERPAPI_KEY.trim();
            String query = name.isEmpty()
                ? (expanded.optString("url").isEmpty() ? token : expanded.optString("url"))
                : name;
            if (!serpKey.isEmpty() && !serpKey.contains("paste-your")) {
                JSONObject hit = serpMaps(query, lang, serpKey, coords);
                if (hit != null) {
                    if (name.isEmpty() || isConsentTitle(name) || looksLikeMapsSlug(name)) {
                        name = hit.optString("name", "");
                        out.put("name", name);
                    }
                    if (area.isEmpty() || looksLikeMapsSlug(area)) {
                        String hitArea = hit.optString("area", "");
                        if (!hitArea.isEmpty()) {
                            area = hitArea;
                            out.put("area", area);
                        }
                    }
                    if (out.optString("category").isEmpty()) out.put("category", hit.optString("category", ""));
                    if (out.optString("dataId").isEmpty()) out.put("dataId", hit.optString("dataId", ""));
                    if (out.optDouble("rating", 0) == 0) out.put("rating", hit.optDouble("rating", 0));
                    if (out.optString("intro").isEmpty()) out.put("intro", hit.optString("intro", ""));
                    if (out.optString("coords").isEmpty() && !hit.optString("coords", "").isEmpty()) {
                        coords = hit.optString("coords");
                        out.put("coords", coords);
                    }
                    if (out.optString("source").isEmpty()) out.put("source", "serpapi");
                }
            }
            name = out.optString("name", "");
            if (isConsentTitle(name)) {
                name = "";
                out.put("name", "");
            }
            area = out.optString("area", "");
            coords = out.optString("coords", "");
            if (name.isEmpty() || area.isEmpty() || coords.isEmpty() || out.optString("category").isEmpty()) {
                JSONObject geo = nominatim(name, area, coords, language == null || language.isBlank() ? "en" : language);
                if (geo != null) {
                    if (name.isEmpty() || isConsentTitle(name)) {
                        String geoName = geo.optString("name", "");
                        if (!isConsentTitle(geoName)) out.put("name", geoName);
                    }
                    if (area.isEmpty()) out.put("area", geo.optString("area", ""));
                    if (out.optString("category").isEmpty()) out.put("category", geo.optString("category", ""));
                    if (out.optString("coords").isEmpty() && !geo.optString("coords", "").isEmpty()) {
                        out.put("coords", geo.optString("coords"));
                    }
                    if (out.optString("source").isEmpty()) out.put("source", "nominatim");
                }
            }
            if (isConsentTitle(out.optString("name"))) out.put("name", "");
            String dataId = out.optString("dataId", "");
            if (!serpKey.isEmpty() && !serpKey.contains("paste-your")
                && dataId.matches("(?i)0x[0-9a-f]+:0x[0-9a-f]+")) {
                out.put("reviews", serpReviews(dataId, lang, serpKey));
            }
            if (out.optString("source").isEmpty() && !out.optString("url").isEmpty()) out.put("source", "url");
        } catch (Exception ignored) {}
        return out.toString();
    }

    private static JSONObject serpMaps(String query, String language, String key, String coords) {
        if (query == null || query.isEmpty()) return null;
        try {
            String endpoint = "https://serpapi.com/search.json?engine=google_maps&type=search&q=" +
                URLEncoder.encode(query, StandardCharsets.UTF_8) +
                "&hl=" + URLEncoder.encode(language, StandardCharsets.UTF_8) +
                "&api_key=" + URLEncoder.encode(key, StandardCharsets.UTF_8);
            if (coords != null && coords.matches("^-?\\d+\\.\\d+,-?\\d+\\.\\d+$")) {
                endpoint += "&ll=" + URLEncoder.encode("@" + coords + ",14z", StandardCharsets.UTF_8);
            }
            JSONObject data = httpJson(endpoint);
            if (data == null) return null;
            JSONObject place = data.optJSONObject("place_results");
            if (place == null) {
                JSONArray local = data.optJSONArray("local_results");
                if (local != null && local.length() > 0) place = local.getJSONObject(0);
            }
            if (place == null || place.optString("title").isEmpty()) return null;
            StringBuilder category = new StringBuilder(place.optString("type", ""));
            JSONArray types = place.optJSONArray("types");
            if (types != null) {
                for (int i = 0; i < types.length(); i++) {
                    if (category.length() > 0) category.append(' ');
                    category.append(types.optString(i));
                }
            }
            JSONObject gps = place.optJSONObject("gps_coordinates");
            String hitCoords = "";
            if (gps != null) {
                double lat = gps.optDouble("latitude", gps.optDouble("lat", Double.NaN));
                double lng = gps.optDouble("longitude", gps.optDouble("lng", gps.optDouble("lon", Double.NaN)));
                if (!Double.isNaN(lat) && !Double.isNaN(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
                    hitCoords = lat + "," + lng;
                }
            }
            return new JSONObject()
                .put("name", place.optString("title"))
                .put("area", place.optString("address", place.optString("complete_address", "")))
                .put("category", category.toString())
                .put("dataId", place.optString("data_id", ""))
                .put("rating", place.optDouble("rating", 0))
                .put("intro", place.optString("description", ""))
                .put("coords", hitCoords);
        } catch (Exception e) {
            return null;
        }
    }

    private static JSONArray serpReviews(String dataId, String language, String key) {
        JSONArray out = new JSONArray();
        try {
            String endpoint = "https://serpapi.com/search.json?engine=google_maps_reviews&data_id=" +
                URLEncoder.encode(dataId, StandardCharsets.UTF_8) +
                "&hl=" + URLEncoder.encode(language, StandardCharsets.UTF_8) +
                "&sort_by=newestFirst&no_cache=true&api_key=" +
                URLEncoder.encode(key, StandardCharsets.UTF_8);
            JSONObject data = httpJson(endpoint);
            if (data == null) return out;
            JSONArray rows = data.optJSONArray("reviews");
            if (rows == null) return out;
            for (int i = 0; i < rows.length() && out.length() < 5; i++) {
                JSONObject review = rows.getJSONObject(i);
                JSONObject snippet = review.optJSONObject("extracted_snippet");
                String translated = snippet == null ? "" : snippet.optString("translated", "");
                String original = snippet == null ? "" : snippet.optString("original", "");
                String text = !translated.isEmpty() ? translated
                    : (!original.isEmpty() ? original : review.optString("snippet", ""));
                if (text.isEmpty()) continue;
                JSONObject user = review.optJSONObject("user");
                out.put(new JSONObject()
                    .put("author", user == null ? "" : user.optString("name", ""))
                    .put("date", review.optString("iso_date", review.optString("date", "")))
                    .put("rating", review.optDouble("rating", 0))
                    .put("original", original)
                    .put("text", text)
                    .put("source", "google_maps"));
            }
        } catch (Exception ignored) {}
        return out;
    }

    private static boolean titlesClose(String a, String b) {
        String left = normalizeTitle(a), right = normalizeTitle(b);
        if (left.isEmpty() || right.isEmpty()) return false;
        return left.equals(right) || left.startsWith(right + " ") || right.startsWith(left + " ")
            || left.contains(right) || right.contains(left);
    }

    private static String normalizeTitle(String value) {
        if (value == null) return "";
        String n = java.text.Normalizer.normalize(value, java.text.Normalizer.Form.NFD)
            .replaceAll("\\p{M}+", "")
            .toLowerCase(Locale.ROOT)
            .replaceAll("[^\\p{L}\\p{N}]+", " ")
            .trim();
        return n.replaceAll("\\s+", " ");
    }

    private static JSONArray tripadvisorReviews(String name, String area, String key) {
        JSONArray out = new JSONArray();
        try {
            if (name == null || name.trim().isEmpty()) return out;
            String query = (area == null || area.isBlank()) ? name.trim() : (name.trim() + " " + area.trim());
            String search = "https://serpapi.com/search.json?engine=tripadvisor&q=" +
                URLEncoder.encode(query, StandardCharsets.UTF_8) +
                "&ssrc=a&limit=8&api_key=" + URLEncoder.encode(key, StandardCharsets.UTF_8);
            JSONObject found = httpJson(search);
            if (found == null) return out;
            JSONArray places = found.optJSONArray("places");
            JSONArray locations = found.optJSONArray("locations");
            JSONArray ranked = new JSONArray();
            if (places != null) {
                for (int i = 0; i < places.length(); i++) ranked.put(places.getJSONObject(i));
            }
            if (locations != null) {
                for (int i = 0; i < locations.length(); i++) ranked.put(locations.getJSONObject(i));
            }
            JSONObject pick = null;
            for (int i = 0; i < ranked.length(); i++) {
                JSONObject place = ranked.getJSONObject(i);
                String type = place.optString("place_type", place.optString("location_type", ""));
                Object placeId = place.has("place_id") ? place.get("place_id")
                    : (place.has("location_id") ? place.get("location_id") : null);
                if (placeId == null || "GEO".equals(type) || "ATTRACTION_PRODUCT".equals(type)) continue;
                place.put("place_id", placeId);
                if (titlesClose(place.optString("title"), name)) { pick = place; break; }
                if (pick == null) pick = place;
            }
            if (pick == null) return out;
            String reviewsUrl = "https://serpapi.com/search.json?engine=tripadvisor_reviews&place_id=" +
                URLEncoder.encode(String.valueOf(pick.get("place_id")), StandardCharsets.UTF_8) +
                "&sort_by=most_recent&limit=5&api_key=" + URLEncoder.encode(key, StandardCharsets.UTF_8);
            JSONObject data = httpJson(reviewsUrl);
            if (data == null) return out;
            JSONArray rows = data.optJSONArray("reviews");
            if (rows == null) return out;
            for (int i = 0; i < rows.length() && out.length() < 3; i++) {
                JSONObject review = rows.getJSONObject(i);
                String text = review.optString("snippet", "");
                if (text.isEmpty()) {
                    String title = review.optString("title", "");
                    String body = review.optString("text", "");
                    text = title.isEmpty() ? body : (body.isEmpty() ? title : title + " — " + body);
                }
                if (text.isEmpty()) continue;
                JSONObject who = review.optJSONObject("author");
                if (who == null) who = review.optJSONObject("user");
                String author = "";
                if (who != null) {
                    author = who.optString("username", who.optString("display_name", who.optString("name", "")));
                }
                out.put(new JSONObject()
                    .put("author", author)
                    .put("date", review.optString("date", ""))
                    .put("rating", review.optDouble("rating", 0))
                    .put("text", text)
                    .put("source", "tripadvisor"));
            }
        } catch (Exception ignored) {}
        return out;
    }

    private static JSONArray yelpReviews(String name, String area, String key) {
        JSONArray out = new JSONArray();
        try {
            if (name == null || name.trim().isEmpty() || area == null || area.trim().isEmpty()) return out;
            String search = "https://serpapi.com/search.json?engine=yelp&find_desc=" +
                URLEncoder.encode(name.trim(), StandardCharsets.UTF_8) +
                "&find_loc=" + URLEncoder.encode(area.trim(), StandardCharsets.UTF_8) +
                "&api_key=" + URLEncoder.encode(key, StandardCharsets.UTF_8);
            JSONObject found = httpJson(search);
            if (found == null) return out;
            JSONArray rows = found.optJSONArray("organic_results");
            if (rows == null) return out;
            String placeId = "";
            for (int i = 0; i < rows.length(); i++) {
                JSONObject row = rows.getJSONObject(i);
                JSONArray ids = row.optJSONArray("place_ids");
                if (ids == null || ids.length() == 0) continue;
                if (titlesClose(row.optString("title"), name) || placeId.isEmpty()) {
                    placeId = String.valueOf(ids.get(0));
                    if (titlesClose(row.optString("title"), name)) break;
                }
            }
            if (placeId.isEmpty()) return out;
            String reviewsUrl = "https://serpapi.com/search.json?engine=yelp_reviews&place_id=" +
                URLEncoder.encode(placeId, StandardCharsets.UTF_8) +
                "&sortby=date_desc&num=5&api_key=" + URLEncoder.encode(key, StandardCharsets.UTF_8);
            JSONObject data = httpJson(reviewsUrl);
            if (data == null) return out;
            JSONArray reviews = data.optJSONArray("reviews");
            if (reviews == null) return out;
            for (int i = 0; i < reviews.length() && out.length() < 3; i++) {
                JSONObject review = reviews.getJSONObject(i);
                JSONObject comment = review.optJSONObject("comment");
                String text = comment == null ? "" : comment.optString("text", "");
                if (text.isEmpty()) text = review.optString("snippet", review.optString("text", ""));
                if (text.isEmpty()) continue;
                JSONObject user = review.optJSONObject("user");
                out.put(new JSONObject()
                    .put("author", user == null ? "" : user.optString("name", ""))
                    .put("date", review.optString("date", ""))
                    .put("rating", review.optDouble("rating", 0))
                    .put("text", text)
                    .put("source", "yelp"));
            }
        } catch (Exception ignored) {}
        return out;
    }

    private static JSONObject httpJson(String endpoint) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(endpoint).openConnection();
        conn.setRequestMethod("GET");
        conn.setRequestProperty("User-Agent", "PocketPlaces/0.1");
        conn.setRequestProperty("Accept", "application/json");
        conn.setConnectTimeout(7000);
        conn.setReadTimeout(8000);
        try {
            if (conn.getResponseCode() != 200) return null;
            return new JSONObject(readBody(conn));
        } finally {
            conn.disconnect();
        }
    }

    private static JSONObject httpJsonPost(String endpoint, JSONObject body) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(endpoint).openConnection();
        conn.setRequestMethod("POST");
        conn.setDoOutput(true);
        conn.setRequestProperty("User-Agent", "PocketPlaces/0.1");
        conn.setRequestProperty("Accept", "application/json");
        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        conn.setConnectTimeout(7000);
        conn.setReadTimeout(18000);
        byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
        conn.getOutputStream().write(bytes);
        try {
            if (conn.getResponseCode() != 200) return null;
            return new JSONObject(readBody(conn));
        } finally {
            conn.disconnect();
        }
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

    private static final String CONSENT_COOKIE = "CONSENT=YES+; SOCS=CAESHAgBEhIaAB";

    private static boolean isConsentHost(String host) {
        return host != null && host.toLowerCase(Locale.ROOT).startsWith("consent.");
    }

    private static String decodeMapsLabel(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        String text = raw.replace('+', ' ');
        try {
            text = URLDecoder.decode(text, StandardCharsets.UTF_8);
        } catch (Exception ignored) {}
        return text.replaceAll("\\s+", " ").trim();
    }

    private static boolean looksLikeMapsSlug(String raw) {
        if (raw == null || raw.isEmpty()) return false;
        if (raw.indexOf('+') >= 0) return true;
        if (raw.length() > 48 && raw.indexOf(',') >= 0) return true;
        return raw.matches("(?is).*,\\s*(?:R\\.|Rua|Av\\.?|Avenida|Street|St\\.|Rd\\.|Road|Calle|Travessa|Largo|Praça|Plaza|\\d{4}-\\d{3}|\\d{5}).*");
    }

    private static JSONObject splitMapsPlaceLabel(String raw) throws Exception {
        String clipped = decodeMapsLabel(raw);
        int at = clipped.indexOf('@');
        if (at >= 0) clipped = clipped.substring(0, at).trim();
        JSONObject out = new JSONObject().put("name", clipped).put("area", "");
        if (clipped.isEmpty() || clipped.indexOf(',') < 0) return out;
        String[] parts = clipped.split("\\s*,\\s*");
        if (parts.length < 2) return out;
        Pattern addressy = Pattern.compile("^(?:R\\.|Rua|Av\\.?|Avenida|Street|St\\.|Rd\\.|Road|Calle|Travessa|Largo|Praça|Plaza|Alameda|Str\\.|C\\.|Camino|Via|\\d)", Pattern.CASE_INSENSITIVE);
        Pattern postal = Pattern.compile("\\b\\d{4}-\\d{3}\\b|\\b\\d{5}(?:-\\d{4})?\\b");
        int cut = -1;
        for (int i = 1; i < parts.length; i++) {
            if (addressy.matcher(parts[i]).find() || postal.matcher(parts[i]).find()) {
                cut = i;
                break;
            }
        }
        if (cut < 0) {
            Pattern geo = Pattern.compile("^(?:Lisboa|Porto|Portugal|Spain|France|Germany|Italy|Brazil|China|Japan|USA|UK|United Kingdom|London|Paris|Berlin|Madrid|Barcelona|New York|Tokyo|Beijing|Shanghai|Hong Kong|Macau|Singapore)", Pattern.CASE_INSENSITIVE);
            for (int i = 1; i < parts.length; i++) {
                if (geo.matcher(parts[i]).find()) {
                    cut = i;
                    break;
                }
            }
        }
        if (cut < 0) return out;
        if (cut <= 0) cut = 1;
        StringBuilder name = new StringBuilder();
        StringBuilder area = new StringBuilder();
        for (int i = 0; i < parts.length; i++) {
            StringBuilder dest = i < cut ? name : area;
            if (dest.length() > 0) dest.append(", ");
            dest.append(parts[i]);
        }
        out.put("name", name.length() == 0 ? clipped : name.toString());
        out.put("area", area.toString());
        return out;
    }

    private static boolean isConsentTitle(String raw) {
        if (raw == null || raw.isBlank()) return false;
        String n = java.text.Normalizer.normalize(raw, java.text.Normalizer.Form.NFD)
            .replaceAll("\\p{M}+", "")
            .toLowerCase(Locale.ROOT)
            .replaceAll("\\s+", " ")
            .trim();
        return n.contains("antes de continuar")
            || n.contains("before you continue")
            || n.contains("avant de continuer")
            || n.contains("prima di continuare")
            || n.matches(".*bevor (sie |du )?fortfahren.*")
            || n.contains("voordat u doorgaat")
            || n.matches(".*zanim (przejdziesz|zaczniesz).*")
            || n.contains("mielott folytat")
            || n.matches(".*inainte (de a continua|sa continui).*")
            || n.contains("antes de seguir")
            || n.contains("계속하기 전에")
            || n.contains("继续之前") || n.contains("繼續之前")
            || n.contains("続行する前") || n.contains("続ける前");
    }

    private static String scrubTitle(String raw) {
        if (raw == null) return "";
        String cleaned = raw.replaceAll("(?i)\\s*[-–—|·•]\\s*Google Maps\\s*$", "").trim();
        return isConsentTitle(cleaned) ? "" : cleaned;
    }

    private static String unwrapConsent(String raw, String base) {
        try {
            URI u = base == null || base.isEmpty() ? URI.create(raw) : URI.create(base).resolve(raw);
            if (!isConsentHost(u.getHost()) && (u.getPath() == null || !u.getPath().toLowerCase(Locale.ROOT).contains("/consent"))) {
                return u.toString();
            }
            String query = u.getRawQuery();
            if (query == null) return "";
            for (String part : query.split("&")) {
                int eq = part.indexOf('=');
                if (eq < 0) continue;
                if (!"continue".equals(part.substring(0, eq))) continue;
                return URLDecoder.decode(part.substring(eq + 1), StandardCharsets.UTF_8);
            }
        } catch (Exception ignored) {}
        return "";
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
        if (out.optString("url").isEmpty()) {
            Matcher cont = Pattern.compile("(?i)[?&]continue=([^&\"'<\\s]+)").matcher(html);
            if (cont.find()) {
                try {
                    out.put("url", URLDecoder.decode(cont.group(1).replace("&amp;", "&"), StandardCharsets.UTF_8));
                } catch (Exception ignored) {
                    out.put("url", cont.group(1));
                }
            }
        }
        return out;
    }

    private static JSONObject expand(String raw) throws Exception {
        JSONObject out = new JSONObject().put("url", raw).put("name", "").put("area", "").put("dataId", "").put("coords", "");
        String current = raw;
        URI start = URI.create(current);
        if (isConsentHost(start.getHost())) {
            String cont = unwrapConsent(current, null);
            if (cont.isEmpty()) return out;
            current = cont;
            start = URI.create(current);
        }
        if (!mapsHostOk(start.getHost(), start.getPath()) && !isShort(start)) return out;
        if (!isShort(start) && mapsHostOk(start.getHost(), start.getPath())) {
            JSONObject details = empty();
            fillFromUrl(details, current);
            return new JSONObject()
                .put("url", current)
                .put("name", details.optString("name"))
                .put("area", details.optString("area"))
                .put("dataId", details.optString("dataId"))
                .put("coords", details.optString("coords"));
        }
        String html = "";
        String finalStr = current;
        for (int hop = 0; hop < 8; hop++) {
            URI here = URI.create(current);
            if (isConsentHost(here.getHost())) {
                String cont = unwrapConsent(current, null);
                if (!cont.isEmpty() && !cont.equals(current)) {
                    current = cont;
                    continue;
                }
                break;
            }
            if (!isShort(here) && mapsHostOk(here.getHost(), here.getPath())) {
                finalStr = current;
                break;
            }
            HttpURLConnection conn = (HttpURLConnection) new URL(current).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("User-Agent", "PocketPlaces/0.1");
            conn.setRequestProperty("Cookie", CONSENT_COOKIE);
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
            try {
                conn.connect();
                int code = conn.getResponseCode();
                String location = conn.getHeaderField("Location");
                if (location != null && !location.isEmpty() && code >= 300 && code < 400) {
                    String next = unwrapConsent(location, current);
                    if (next.isEmpty()) next = URI.create(current).resolve(location).toString();
                    URI n = URI.create(next);
                    if (isConsentHost(n.getHost())) {
                        String cont = unwrapConsent(next, null);
                        if (!cont.isEmpty()) next = cont;
                    }
                    current = next;
                    continue;
                }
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
                html = body.toString();
                finalStr = conn.getURL().toString();
                if (isConsentHost(URI.create(finalStr).getHost())) {
                    String cont = unwrapConsent(finalStr, null);
                    if (!cont.isEmpty() && !cont.equals(finalStr)) {
                        current = cont;
                        html = "";
                        continue;
                    }
                }
                JSONObject hints = hintsFromHtml(html);
                if (!hints.optString("url").isEmpty()) {
                    try {
                        String next = unwrapConsent(hints.optString("url"), finalStr);
                        if (next.isEmpty()) next = URI.create(finalStr).resolve(hints.optString("url")).toString();
                        URI target = URI.create(next);
                        if (isConsentHost(target.getHost())) {
                            String cont = unwrapConsent(next, null);
                            if (!cont.isEmpty()) {
                                next = cont;
                                target = URI.create(next);
                            }
                        }
                        if (mapsHostOk(target.getHost(), target.getPath()) || isConsentHost(target.getHost()) || isShort(target)) {
                            current = next;
                            html = "";
                            continue;
                        }
                    } catch (Exception ignored) {}
                }
                break;
            } finally {
                conn.disconnect();
            }
        }
        try {
            URI done = URI.create(finalStr);
            if (isConsentHost(done.getHost())) {
                String cont = unwrapConsent(finalStr, null);
                if (!cont.isEmpty()) finalStr = cont;
            }
            done = URI.create(finalStr);
            if (!mapsHostOk(done.getHost(), done.getPath())) finalStr = raw;
        } catch (Exception ignored) {
            finalStr = raw;
        }
        JSONObject details = empty();
        fillFromUrl(details, finalStr);
        JSONObject hints = hintsFromHtml(html);
        String name = details.optString("name").isEmpty() ? hints.optString("name") : details.optString("name");
        if (isConsentTitle(name)) name = "";
        JSONObject split = splitMapsPlaceLabel(name);
        name = split.optString("name", name);
        String area = details.optString("area");
        if (area.isEmpty()) area = split.optString("area", "");
        out.put("url", details.optString("url").isEmpty()
            ? (mapsHostOk(URI.create(finalStr).getHost(), URI.create(finalStr).getPath()) ? finalStr : "")
            : details.optString("url"));
        out.put("name", name);
        out.put("area", area);
        out.put("dataId", details.optString("dataId").isEmpty() ? hints.optString("dataId") : details.optString("dataId"));
        out.put("coords", details.optString("coords").isEmpty() ? hints.optString("coords") : details.optString("coords"));
        return out;
    }

    private static void fillFromUrl(JSONObject out, String raw) throws Exception {
        URI u = URI.create(raw);
        if (!mapsHostOk(u.getHost(), u.getPath())) return;
        out.put("url", raw);
        String path = u.getPath() == null ? "" : u.getPath();
        Matcher place = PLACE_PATH.matcher(path);
        String label = "";
        if (place.find()) {
            label = decodeMapsLabel(place.group(1));
            if (label.matches("^(@|[-+]?\\d+\\.\\d+,|place_id:).*")) label = "";
        }
        if (label.isEmpty() && u.getQuery() != null) {
            for (String part : u.getQuery().split("&")) {
                int eq = part.indexOf('=');
                if (eq < 0) continue;
                String key = part.substring(0, eq);
                if ("query".equals(key) || "q".equals(key)) {
                    label = decodeMapsLabel(part.substring(eq + 1));
                    break;
                }
            }
        }
        JSONObject split = splitMapsPlaceLabel(label);
        String name = split.optString("name", "");
        out.put("name", name);
        if (out.optString("area").isEmpty()) out.put("area", split.optString("area", ""));
        if (!name.isEmpty()) out.put("source", "url");
        Matcher id = DATA_ID.matcher(raw);
        if (id.find()) out.put("dataId", id.group().replaceAll("(?i)%3a", ":"));
        Matcher coords = COORDS.matcher(path);
        if (coords.find()) out.put("coords", coords.group(1) + "," + coords.group(2));
    }

    static String geocode(String name, String area, String language) {
        try {
            JSONObject geo = nominatim(
                name == null ? "" : name,
                area == null ? "" : area,
                "",
                language == null || language.isBlank() ? "en" : language
            );
            if (geo == null) return new JSONObject().put("coords", "").toString();
            return new JSONObject()
                .put("coords", geo.optString("coords", ""))
                .put("name", geo.optString("name", name == null ? "" : name))
                .put("area", geo.optString("area", area == null ? "" : area))
                .toString();
        } catch (Exception e) {
            return "{\"coords\":\"\"}";
        }
    }

    private static JSONObject nominatim(String name, String area, String coords, String language) throws Exception {
        String query = "";
        if (name != null && !name.trim().isEmpty()) query = name.trim();
        if (area != null && !area.trim().isEmpty()) {
            query = query.isEmpty() ? area.trim() : query + ", " + area.trim();
        }
        if (!query.isEmpty()) {
            String endpoint = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q=" +
                URLEncoder.encode(query, StandardCharsets.UTF_8) + "&accept-language=" +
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
                String hitCoords = coords == null ? "" : coords;
                String lat = hit.optString("lat", "");
                String lon = hit.optString("lon", "");
                if (!lat.isEmpty() && !lon.isEmpty()) hitCoords = lat + "," + lon;
                String type = hit.optString("type", "");
                String klass = hit.optString("class", "");
                String category = (type + " " + klass).trim();
                return new JSONObject()
                    .put("name", hit.optString("name", name == null ? query : name))
                    .put("area", hit.optString("display_name", ""))
                    .put("category", category)
                    .put("coords", hitCoords);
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
        String type = hit.optString("type", "");
        String klass = hit.optString("class", "");
        return new JSONObject()
            .put("name", hit.optString("name", ""))
            .put("area", area)
            .put("category", (type + " " + klass).trim())
            .put("coords", coords);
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
