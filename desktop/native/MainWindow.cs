using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("Ink & Blades")]
[assembly: System.Reflection.AssemblyVersion("0.3.0.0")]

internal sealed partial class MainWindow : Form
{
    private readonly JavaScriptSerializer json = new JavaScriptSerializer();
    private readonly CookieContainer cookies = new CookieContainer();
    private readonly HttpClient api;
    private Uri endpoint;
    private Dictionary<string, object> user;
    private TableLayoutPanel screen;
    private Label status;
    private bool busy;

    [STAThread]
    static void Main()
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new MainWindow());
    }

    private MainWindow()
    {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        api = new HttpClient(new HttpClientHandler { CookieContainer = cookies, AllowAutoRedirect = false });
        api.Timeout = TimeSpan.FromSeconds(15);
        Text = "Ink & Blades";
        Font = new Font("Microsoft YaHei UI", 10);
        AutoScaleMode = AutoScaleMode.Font;
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(850, 660);
        MinimumSize = new Size(420, 410);
        using (var iconStream = GetType().Assembly.GetManifestResourceStream("InkBlades.ico"))
            if (iconStream != null) Icon = new Icon(iconStream);
        try
        {
            using (var reader = new StreamReader(GetType().Assembly.GetManifestResourceStream("site.json")))
                endpoint = new Uri(Value(json.DeserializeObject(reader.ReadToEnd()), "url"));
            if (endpoint.Scheme != "https" || endpoint.UserInfo.Length != 0) endpoint = null;
        }
        catch (Exception) { endpoint = null; }
        Home();
    }

    private void Page(string title)
    {
        var previous = screen;
        screen = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(18), ColumnCount = 1 };
        screen.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
        Controls.Add(screen);
        if (previous != null) { Controls.Remove(previous); previous.Dispose(); }
        Row(new Label { Text = title, Font = new Font(Font.FontFamily, 21, FontStyle.Bold), AutoSize = true });
        status = new Label { AutoSize = true, ForeColor = Color.FromArgb(74, 85, 104), Margin = new Padding(3, 8, 3, 8) };
        Row(status);
    }

    private void Row(Control control, bool fill = false)
    {
        int row = screen.RowCount++;
        screen.RowStyles.Add(new RowStyle(fill ? SizeType.Percent : SizeType.AutoSize, fill ? 100 : 0));
        if (fill) control.Dock = DockStyle.Fill;
        screen.Controls.Add(control, 0, row);
    }

    private void Actions(params Control[] controls)
    {
        var row = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Fill };
        row.Controls.AddRange(controls);
        Row(row);
    }

    private Button Button(string title, Action action)
    {
        var button = new Button { Text = title, AutoSize = true, Height = 34, Padding = new Padding(8, 2, 8, 2) };
        button.Click += delegate { if (!busy) action(); };
        return button;
    }

    private TextBox Input(string title, bool password = false)
    {
        Row(new Label { Text = title, AutoSize = true, Margin = new Padding(3, 8, 3, 2) });
        var field = new TextBox { AccessibleName = title, Width = 300, UseSystemPasswordChar = password };
        Row(field);
        return field;
    }

    private void Home()
    {
        Page("Ink & Blades");
        if (user == null)
        {
            status.Text = endpoint == null ? "服务地址配置无效。" : "登录后可查看公共聊天和已加入的群聊。";
            Actions(Button("登录", () => Auth(false)), Button("注册", () => Auth(true)), Button("设置", Settings));
        }
        else
        {
            status.Text = Value(user, "nickname") + " · UID " + Value(user, "uid");
            Actions(Button("公共聊天", () => Chat(0, "公共聊天")), Button("我的群聊", Groups), Button("设置", Settings));
        }
        Actions(Button("赛事资料", Guides), Button("社区动态", Feed), Button("专栏", Columns), Button("赛事成绩", Rankings));
        if (user != null) Actions(Button("好友与私聊", Friends), Button("消息通知", Notifications));
        if (user != null) Actions(Button("个人主页",()=>Profile(Value(user,"uid"))),Button("赛事报名",Registration),Button("我的队伍",Teams),Button("招募大厅",Recruitment));
        if (user != null) Actions(Button("赛事工作台", Workspace));
    }

    private void Settings()
    {
        Page("设置");
        status.Text = "服务地址  " + (endpoint == null ? "未配置" : endpoint.Host);
        if (user != null) Actions(Button("退出登录", () => Run(async () => {
            await Request("/api/platform/logout", new Dictionary<string, object>());
            user = null;
            Home();
        })));
        Actions(Button("返回首页", Home));
    }

    private void Auth(bool register)
    {
        Page(register ? "注册" : "登录");
        var qq = Input("QQ 号");
        var password = Input("密码", true);
        var name = register ? Input("昵称") : null;
        Actions(Button(register ? "创建账号" : "登录", () => Run(async () => {
            var payload = new Dictionary<string, object> { {"qq", qq.Text.Trim()}, {"password", password.Text} };
            if (register) payload.Add("nickname", name.Text.Trim());
            await Request("/api/platform/" + (register ? "register" : "login"), payload);
            var session = await Request("/api/platform/session");
            user = session["user"] as Dictionary<string, object>;
            if (user == null) throw new ServiceError("登录会话未建立，请重试。");
            Home();
        })), Button("返回首页", Home));
        qq.Focus();
    }

    private void Groups()
    {
        Page("我的群聊");
        Actions(Button("创建群聊",NewGroup),Button("入群邀请",GroupInvites));
        Actions(Button("刷新", Groups), Button("返回首页", Home));
        var list = new ListBox { IntegralHeight = false, AccessibleName = "我的群聊", DisplayMember = "Label" };
        Row(list, true);
        Action open = () => {
            var group = list.SelectedItem as Group;
            if (group != null && !busy) Chat(group.Id, group.Name);
        };
        list.DoubleClick += delegate { open(); };
        Actions(Button("打开选中的群聊", open));
        Run(async () => {
            var result = await Request("/api/groups");
            foreach (var row in Rows(result, "groups"))
                list.Items.Add(new Group { Id = Convert.ToInt64(Value(row, "id")), Name = Value(row, "name"), Unread = Value(row, "unread") });
            if (list.Items.Count == 0) status.Text = "暂无群聊。";
        });
    }

    private void Chat(long id, string name)
    {
        Page(name);
        if (id != 0) Actions(Button("群资料",()=>GroupInfo(id)));
        string path = id == 0 ? "/api/platform/chat" : "/api/groups/messages";
        var messages = new RichTextBox { ReadOnly = true, DetectUrls = false, AccessibleName = "聊天记录", BackColor = SystemColors.Window };
        Func<Task> refresh = async () => {
            var result = await Request(id == 0 ? path : path + "?id=" + id);
            var text = new StringBuilder();
            foreach (var message in Rows(result, "messages"))
            {
                string sender = Value(message, "senderAlias");
                if (String.IsNullOrEmpty(sender)) sender = Value(message, "nickname");
                text.AppendLine(sender).AppendLine(Value(message, "body")).AppendLine();
            }
            messages.Text = text.Length == 0 ? "暂无消息。" : text.ToString();
            messages.SelectionStart = messages.TextLength;
            messages.ScrollToCaret();
        };
        Actions(Button("刷新消息", () => Run(refresh)), Button("返回", id == 0 ? (Action)Home : Groups));
        Row(messages, true);
        var draft = new TextBox { AccessibleName = "消息", Multiline = true, Height = 58, Dock = DockStyle.Fill };
        Row(draft);
        Actions(Button("发送", () => Run(async () => {
            string body = draft.Text.Trim();
            if (body.Length == 0) return;
            var payload = new Dictionary<string, object> { {"body", body} };
            if (id != 0) payload.Add("id", id);
            await Request(path, payload);
            draft.Clear();
            await refresh();
        })));
        Run(refresh);
    }

    private async void Run(Func<Task> action)
    {
        if (busy) return;
        busy = true;
        status.Text = "正在连接…";
        Label original = status;
        try
        {
            await action();
            if (status == original && original.Text == "正在连接…") original.Text = "";
        }
        catch (Exception error)
        {
            if (!IsDisposed) status.Text = error is ServiceError ? error.Message :
                error is TaskCanceledException ? "连接服务器超时，请稍后重试。" :
                "连接服务器失败：" + error.GetBaseException().Message;
        }
        finally { busy = false; }
    }

    private async Task<Dictionary<string, object>> Request(string path, Dictionary<string, object> body = null)
    {
        if (endpoint == null) throw new ServiceError("服务地址无效。");
        using (var request = new HttpRequestMessage(body == null ? HttpMethod.Get : HttpMethod.Post, new Uri(endpoint, path)))
        {
            request.Headers.Add("X-SJD-Request", "1");
            request.Headers.Accept.ParseAdd("application/json");
            if (body != null) request.Content = new StringContent(json.Serialize(body), Encoding.UTF8, "application/json");
            using (var response = await api.SendAsync(request))
            {
                string raw = await response.Content.ReadAsStringAsync();
                Dictionary<string, object> data = null;
                try { data = json.DeserializeObject(raw) as Dictionary<string, object>; }
                catch (ArgumentException) { }
                catch (InvalidOperationException) { }
                if (!response.IsSuccessStatusCode)
                {
                    string details = Value(data, "error");
                    throw new ServiceError(details == "" ? "请求失败（" + (int)response.StatusCode + "）。" : details);
                }
                if (data == null) throw new ServiceError("服务器未返回有效的数据。");
                return data;
            }
        }
    }

    private static string Value(object row, string key)
    {
        var data = row as Dictionary<string, object>;
        object value;
        return data != null && data.TryGetValue(key, out value) ? Convert.ToString(value) : "";
    }

    private static object[] Rows(Dictionary<string, object> data, string key)
    {
        object rows;
        return data.TryGetValue(key, out rows) ? (rows as object[] ?? new object[0]) : new object[0];
    }

    private sealed class ServiceError : Exception
    {
        internal ServiceError(string message) : base(message) {}
    }

    private sealed class Group
    {
        internal long Id;
        internal string Name;
        internal string Unread;
        public string Label { get { return String.IsNullOrEmpty(Unread) || Unread == "0" ? Name : Name + " · 未读 " + Unread; } }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) api.Dispose();
        base.Dispose(disposing);
    }
}
