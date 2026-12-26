using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed partial class MainWindow
{
    private static string ContentFile(string name)
    {
        return Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Content", name);
    }

    private static bool Flag(object row, string key)
    {
        string value = Value(row, key);
        return value == "1" || String.Equals(value, "true", StringComparison.OrdinalIgnoreCase);
    }

    private void Guides()
    {
        Page("赛事资料");
        Actions(Button("返回首页", Home), Button("保存完整规则文档", () => {
            using (var save = new SaveFileDialog { FileName = "比赛规则.docx", Filter = "Word 文档|*.docx" })
                if (save.ShowDialog(this) == DialogResult.OK)
                    Run(() => { File.Copy(ContentFile("competition-rules.docx"), save.FileName, true); return Task.FromResult(0); });
        }));
        var sections = json.Deserialize<Dictionary<string, string>>(File.ReadAllText(ContentFile("guide.json")));
        var tabs = new TabControl();
        Row(tabs, true);
        foreach (var entry in sections)
        {
            var tab = new TabPage(entry.Key);
            var text = new RichTextBox { ReadOnly = true, BorderStyle = BorderStyle.None, Dock = DockStyle.Fill, BackColor = Color.White, Text = entry.Value };
            tab.Controls.Add(text);
            string[] files;
            switch (entry.Key)
            {
                case "比赛地图": files = new[]{"match-map.png"}; break;
                case "赛事人员": files = new[]{"organizer.jpg","judge.jpg","judge-fanye.jpg","judge-zhongzh.jpg"}; break;
                case "干员 · 威龙": files = new[]{"operator-vyron.jpg"}; break;
                case "干员 · 骇爪": files = new[]{"operator-claw.jpg"}; break;
                case "干员 · 乌鲁鲁": files = new[]{"operator-uluru.jpg"}; break;
                case "干员 · 蜂医": files = new[]{"operator-medic.jpg"}; break;
                default: files = new string[0]; break;
            }
            if (files.Length > 0)
            {
                var gallery = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 155, AutoScroll = true };
                foreach (string filename in files)
                {
                    var thumb = new PictureBox { Width = 140, Height = 130, SizeMode = PictureBoxSizeMode.Zoom, Cursor = Cursors.Hand };
                    using (var image = Image.FromFile(ContentFile(filename))) thumb.Image = new Bitmap(image, new Size(Math.Max(1, 130*image.Width/image.Height), 130));
                    thumb.Disposed += delegate { thumb.Image.Dispose(); };
                    thumb.Click += delegate {
                        using (var full = Image.FromFile(ContentFile(filename)))
                        using (var viewer = new Form { Text = entry.Key, Size = new Size(900,720), StartPosition = FormStartPosition.CenterParent })
                        {
                            viewer.Controls.Add(new PictureBox { Image = full, Dock = DockStyle.Fill, SizeMode = PictureBoxSizeMode.Zoom });
                            viewer.ShowDialog(this);
                        }
                    };
                    gallery.Controls.Add(thumb);
                }
                tab.Controls.Add(gallery);
            }
            tabs.TabPages.Add(tab);
        }
    }

    private DataGridView Grid(params string[] headings)
    {
        var grid = new DataGridView { ReadOnly = true, AllowUserToAddRows = false, AllowUserToDeleteRows = false,
            RowHeadersVisible = false, MultiSelect = false, SelectionMode = DataGridViewSelectionMode.FullRowSelect,
            AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.Fill, BackgroundColor = Color.White };
        for (int i = 0; i < headings.Length; ++i) grid.Columns.Add("c"+i, headings[i]);
        Row(grid, true);
        return grid;
    }

    private static void Populate(DataGridView grid, object[] rows, params string[] fields)
    {
        grid.Rows.Clear();
        foreach (object row in rows)
            grid.Rows[grid.Rows.Add(fields.Select(f => (object)Value(row, f)).ToArray())].Tag = row;
    }

    private void Selected(DataGridView grid, Action<object> action)
    {
        if (grid.CurrentRow == null) { status.Text = "请先选择一项。"; return; }
        action(grid.CurrentRow.Tag);
    }

    private void OpenRows(DataGridView grid, Action<object> open)
    {
        grid.CellDoubleClick += (s,e) => { if (!busy && e.RowIndex >= 0) open(grid.Rows[e.RowIndex].Tag); };
        Actions(Button("查看详情", () => Selected(grid,open)));
    }

    private void Feed()
    {
        Page("社区动态");
        var query = Input("搜索动态");
        var scope = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 220 };
        scope.Items.AddRange(user == null ? new[]{"公开博客"} : new[]{"公开博客","好友动态","我的关注","我的收藏"});
        scope.SelectedIndex = 0;
        Row(scope);
        var grid = Grid("作者","动态","点赞");
        Func<Task> refresh = async () => {
            string filter = new[]{"blog","friends","following","bookmarks"}[scope.SelectedIndex];
            var data = await Request("/api/feed?scope="+filter+"&q="+Uri.EscapeDataString(query.Text.Trim()));
            Populate(grid,Rows(data,"posts"),"nickname","body","likes");
        };
        Actions(Button("返回首页",Home),Button("搜索 / 刷新",()=>Run(refresh)));
        OpenRows(grid,row=>Post(Value(row,"id")));
        if (user != null) Actions(Button("发布动态", Compose));
        Run(refresh);
    }

    private void Compose()
    {
        Page("发布动态");
        var body = new TextBox { Multiline = true, ScrollBars = ScrollBars.Vertical, AccessibleName = "正文" };
        Row(body,true);
        var friends = new CheckBox { Text="仅好友可见", AutoSize=true };
        Row(friends);
        Actions(Button("返回社区", Feed),Button("发布",()=>Run(async()=>{
            await Request("/api/feed",new Dictionary<string,object>{{"scope",friends.Checked?"friends":"blog"},{"body",body.Text},{"images",new object[0]}});
            BeginInvoke((Action)Feed);
        })));
    }

    private void Post(string id)
    {
        Page("动态详情");
        var content = new RichTextBox {ReadOnly=true,BackColor=Color.White};
        Row(content,true);
        var reply = Input("评论");
        Dictionary<string,object> post = null;
        Func<Task> refresh = async()=>{
            var data = await Request("/api/feed/post?id="+id);
            post=(Dictionary<string,object>)data["post"];
            var comments=await Request("/api/feed/comments?id="+id);
            content.Text=Value(post,"nickname")+"\r\n"+Value(post,"body")+"\r\n\r\n评论\r\n"+
                String.Join("\r\n\r\n",Rows(comments,"comments").Select(x=>Value(x,"nickname")+"　"+Value(x,"body")));
            status.Text=(Flag(post,"liked")?"已点赞":"未点赞")+" · "+(Flag(post,"bookmarked")?"已收藏":"未收藏");
        };
        Actions(Button("返回社区",Feed),Button("刷新",()=>Run(refresh)));
        if(user!=null) Actions(Button("发表评论",()=>Run(async()=>{
            await Request("/api/feed/comments",new Dictionary<string,object>{{"id",Int64.Parse(id)},{"body",reply.Text}});
            reply.Clear(); await refresh();
        })),Button("切换点赞",()=>Run(async()=>{
            if(post==null)return;
            await Request("/api/feed/like",new Dictionary<string,object>{{"id",Int64.Parse(id)},{"liked",!Flag(post,"liked")}});
            await refresh();
        })),Button("切换收藏",()=>Run(async()=>{
            if(post==null)return;
            await Request("/api/feed/bookmark",new Dictionary<string,object>{{"id",Int64.Parse(id)},{"bookmarked",!Flag(post,"bookmarked")}});
            await refresh();
        })));
        Run(refresh);
    }

    private void Columns()
    {
        Page("专栏");
        Actions(Button("返回首页",Home));
        var grid=Grid("专栏","简介");
        OpenRows(grid,row=>Column(Value(row,"id"),Value(row,"title")));
        Run(async()=>Populate(grid,Rows(await Request("/api/columns"),"columns"),"title","description"));
    }

    private void Column(string id,string title)
    {
        Page(title);
        Actions(Button("返回专栏",Columns));
        var grid=Grid("文章","作者");
        OpenRows(grid,row=>Post(Value(row,"id")));
        Run(async()=>Populate(grid,Rows(await Request("/api/columns/detail?id="+id),"articles"),"body","nickname"));
    }

    private void Friends()
    {
        Page("好友与私聊");
        var uid = Input("平台 UID");
        var grid = Grid("昵称","UID","未读");
        Func<Task> refresh = async()=>Populate(grid,Rows(await Request("/api/community/friends"),"friends"),"nickname","uid","unread");
        Func<string,string,Task> change = async(action,target)=>{
            await Request("/api/community/friends",new Dictionary<string,object>{{"action",action},{"uid",target}});
            await refresh();
        };
        Actions(Button("返回首页",Home),Button("刷新",()=>Run(refresh)),Button("发送好友申请",()=>Run(()=>change("request",uid.Text.Trim()))),
            Button("接受申请",()=>Selected(grid,row=>Run(()=>change("accept",Value(row,"uid"))))),
            Button("私聊",()=>Selected(grid,row=>PrivateChat(Value(row,"uid"),Value(row,"nickname")))));
        Run(refresh);
    }

    private void PrivateChat(string uid,string name)
    {
        Page("私聊 · "+name);
        var history=new RichTextBox {ReadOnly=true,BackColor=Color.White};
        Row(history,true);
        var draft=Input("消息");
        Func<Task> refresh=async()=>{
            var data=await Request("/api/community/messages?uid="+uid+"&read=1");
            history.Text=String.Join("\r\n\r\n",Rows(data,"messages").Select(x=>(Flag(x,"mine")?"我":name)+"　"+Value(x,"body")));
            history.SelectionStart=history.TextLength; history.ScrollToCaret();
        };
        Actions(Button("返回好友",Friends),Button("刷新",()=>Run(refresh)),Button("发送",()=>Run(async()=>{
            if(String.IsNullOrWhiteSpace(draft.Text))return;
            await Request("/api/community/messages",new Dictionary<string,object>{{"uid",uid},{"body",draft.Text}});
            draft.Clear();await refresh();
        })));
        Run(refresh);
    }

    private void Notifications()
    {
        Page("消息通知");
        var grid=Grid("来自","类型","内容");
        Func<Task> refresh=async()=>Populate(grid,Rows(await Request("/api/feed/notifications"),"notifications"),"actorNickname","kind","snippet");
        Actions(Button("返回首页",Home),Button("刷新",()=>Run(refresh)),Button("全部标为已读",()=>Run(async()=>{
            await Request("/api/feed/notifications/read",new Dictionary<string,object>()); await refresh();
        })));
        Run(refresh);
    }

    private void Rankings()
    {
        Page("赛事成绩");
        Actions(Button("返回首页",Home));
        var grid=Grid("选手","队伍","带出（万）","奖金（元）");
        Run(async()=>{
            var data=await Request("/api/rankings");
            if(!Flag(data,"published")) {status.Text="赛事成绩尚未公示。";return;}
            Populate(grid,Rows(data,"people"),"nickname","team","carried","prize");
        });
    }
}
