package com.inkblades.mobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.WindowInsets;
import android.widget.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

public final class MainActivity extends Activity {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final CookieManager cookies = new CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER);
    private LinearLayout root;
    private TextView status;
    private URI endpoint;
    private JSONObject user;
    private boolean busy;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        try (BufferedReader reader = reader(getAssets().open("site.json"))) {
            endpoint = URI.create(new JSONObject(read(reader)).getString("url"));
            if (!"https".equals(endpoint.getScheme()) || endpoint.getHost() == null
                    || endpoint.getUserInfo() != null) throw new IOException("HTTPS 地址无效。");
        } catch (Exception error) {
            showHome();
            status.setText("服务地址配置无效。");
            return;
        }
        showHome();
    }

    private void screen(String heading) {
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets safe = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(dp(16) + safe.left, dp(12) + safe.top,
                        dp(16) + safe.right, dp(12) + safe.bottom);
                return WindowInsets.CONSUMED;
            });
        } else {
            root.setPadding(dp(16), dp(12), dp(16), dp(12));
        }
        setContentView(root);
        TextView title = label(heading, 24);
        title.setPadding(0, 0, 0, dp(8));
        root.addView(title);
        status = label("", 14);
        status.setAccessibilityLiveRegion(android.view.View.ACCESSIBILITY_LIVE_REGION_POLITE);
        root.addView(status);
    }

    private void showHome() {
        screen("Ink & Blades");
        if (user == null) {
            status.setText("登录后可查看公共聊天和已加入的群聊。");
            button(root, "登录", () -> auth(false));
            button(root, "注册", () -> auth(true));
        } else {
            status.setText(user.optString("nickname") + " · UID " + user.optString("uid"));
            button(root, "公共聊天", () -> showChat(0, "公共聊天"));
            button(root, "我的群聊", this::groups);
        }
        button(root, "设置", this::settings);
    }

    private void settings() {
        screen("设置");
        status.setText("服务地址\n" + (endpoint == null ? "未配置" : endpoint.getHost()));
        if (user != null) button(root, "退出登录", () -> run(() -> {
            request("/api/platform/logout", new JSONObject());
            cookies.getCookieStore().removeAll();
            return null;
        }, ignored -> { user = null; showHome(); }));
        button(root, "返回首页", this::showHome);
    }

    private void auth(boolean register) {
        screen(register ? "注册" : "登录");
        EditText qq = field("QQ 号", InputType.TYPE_CLASS_NUMBER);
        EditText password = field("密码", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        EditText nickname = register ? field("昵称", InputType.TYPE_CLASS_TEXT) : null;
        button(root, register ? "创建账号" : "登录", () -> {
            String account = qq.getText().toString().trim();
            String secret = password.getText().toString();
            String name = register ? nickname.getText().toString().trim() : "";
            run(() -> {
                JSONObject body = new JSONObject().put("qq", account).put("password", secret);
                if (register) body.put("nickname", name);
                request("/api/platform/" + (register ? "register" : "login"), body);
                return request("/api/platform/session", null).getJSONObject("user");
            }, result -> { user = result; showHome(); });
        });
        button(root, "返回首页", this::showHome);
    }

    private void groups() {
        screen("我的群聊");
        button(root, "刷新", this::groups);
        button(root, "返回首页", this::showHome);
        ScrollView scroll = new ScrollView(this);
        LinearLayout list = new LinearLayout(this);
        list.setOrientation(LinearLayout.VERTICAL);
        scroll.addView(list);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        run(() -> request("/api/groups", null), result -> {
            JSONArray items = result.optJSONArray("groups");
            if (items == null || items.length() == 0) status.setText("暂无群聊。");
            else for (int i = 0; i < items.length(); i++) {
                JSONObject group = items.optJSONObject(i);
                long id = group.optLong("id");
                String name = group.optString("name");
                String unread = group.optInt("unread") > 0 ? " · 未读 " + group.optInt("unread") : "";
                button(list, name + unread, () -> showChat(id, name));
            }
        });
    }

    private void showChat(long id, String name) {
        screen(name);
        LinearLayout actions = new LinearLayout(this);
        root.addView(actions);
        Button reload = button(actions, "刷新消息", () -> {});
        button(actions, "返回", id == 0 ? this::showHome : this::groups);
        ScrollView scroll = new ScrollView(this);
        TextView messages = label("", 16);
        messages.setTextIsSelectable(true);
        scroll.addView(messages);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        EditText draft = field("输入消息", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
        draft.setMaxLines(4);
        String path = id == 0 ? "/api/platform/chat" : "/api/groups/messages";
        Runnable refresh = () -> run(() -> request(id == 0 ? path : path + "?id=" + id, null), result -> {
            JSONArray rows = result.optJSONArray("messages");
            StringBuilder text = new StringBuilder();
            if (rows != null) for (int i = 0; i < rows.length(); i++) {
                JSONObject message = rows.optJSONObject(i);
                String sender = message.optString("senderAlias");
                if (sender.isEmpty()) sender = message.optString("nickname");
                text.append(sender).append('\n').append(message.optString("body")).append("\n\n");
            }
            messages.setText(text.length() == 0 ? "暂无消息。" : text);
            scroll.post(() -> scroll.fullScroll(android.view.View.FOCUS_DOWN));
        });
        reload.setOnClickListener(view -> refresh.run());
        button(root, "发送", () -> {
            String text = draft.getText().toString().trim();
            if (text.isEmpty()) return;
            run(() -> {
                JSONObject body = new JSONObject().put("body", text);
                if (id != 0) body.put("id", id);
                return request(path, body);
            }, result -> { draft.setText(""); refresh.run(); });
        });
        refresh.run();
    }

    private JSONObject request(String path, JSONObject body) throws Exception {
        if (endpoint == null) throw new IOException("服务地址无效。");
        URI address = endpoint.resolve(path);
        HttpsURLConnection connection = (HttpsURLConnection) address.toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(12000);
        connection.setReadTimeout(12000);
        connection.setRequestProperty("Accept", "application/json");
        connection.setRequestProperty("X-SJD-Request", "1");
        for (java.util.Map.Entry<String, java.util.List<String>> header :
                cookies.get(address, java.util.Collections.emptyMap()).entrySet()) {
            connection.setRequestProperty(header.getKey(), android.text.TextUtils.join("; ", header.getValue()));
        }
        try {
            if (body != null) {
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                connection.setDoOutput(true);
                try (OutputStream stream = connection.getOutputStream()) {
                    stream.write(body.toString().getBytes(StandardCharsets.UTF_8));
                }
            }
            int statusCode = connection.getResponseCode();
            cookies.put(address, connection.getHeaderFields());
            boolean success = statusCode >= 200 && statusCode < 300;
            InputStream stream = success ? connection.getInputStream() : connection.getErrorStream();
            JSONObject result = new JSONObject();
            if (stream != null) try (BufferedReader reader = reader(stream)) {
                String response = read(reader);
                try { result = new JSONObject(response); }
                catch (JSONException error) { if (success) throw error; }
            }
            if (!success) throw new IOException(result.optString("error", "请求失败（" + statusCode + "）。"));
            return result;
        } finally {
            connection.disconnect();
        }
    }

    private interface Request { JSONObject send() throws Exception; }
    private interface Result { void show(JSONObject data); }

    private void run(Request request, Result result) {
        if (busy) return;
        busy = true;
        status.setText("正在连接…");
        LinearLayout active = root;
        worker.execute(() -> {
            try {
                JSONObject response = request.send();
                runOnUiThread(() -> {
                    busy = false;
                    if (!isDestroyed() && root == active) { status.setText(""); result.show(response); }
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    busy = false;
                    if (!isDestroyed() && root == active) status.setText(
                            error instanceof IOException && error.getMessage() != null
                            && error.getMessage().matches(".*[\\p{IsHan}].*")
                            ? error.getMessage() : "无法完成请求，请检查网络后重试。");
                });
            }
        });
    }

    private Button button(LinearLayout parent, String text, Runnable action) {
        Button button = new Button(this);
        button.setText(text);
        button.setOnClickListener(v -> { if (!busy) action.run(); });
        parent.addView(button);
        return button;
    }

    private EditText field(String hint, int type) {
        EditText input = new EditText(this);
        input.setHint(hint);
        input.setContentDescription(hint);
        input.setInputType(type);
        root.addView(input, new LinearLayout.LayoutParams(-1, -2));
        return input;
    }

    private TextView label(String text, int size) {
        TextView label = new TextView(this);
        label.setText(text);
        label.setTextSize(size);
        return label;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private static BufferedReader reader(InputStream input) {
        return new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8));
    }

    private static String read(BufferedReader reader) throws IOException {
        StringBuilder text = new StringBuilder();
        for (String line; (line = reader.readLine()) != null;) text.append(line);
        return text.toString();
    }

    @Override protected void onDestroy() {
        worker.shutdownNow();
        super.onDestroy();
    }
}
