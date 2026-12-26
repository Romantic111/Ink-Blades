using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed partial class MainWindow
{
    private static readonly string[] Operators = {"威龙","骇爪","乌鲁鲁","蜂医"};

    private ComboBox Choice(string caption, params string[] options)
    {
        Row(new Label{Text=caption,AutoSize=true});
        var field=new ComboBox{DropDownStyle=ComboBoxStyle.DropDownList,Width=270,AccessibleName=caption};
        field.Items.AddRange(options);
        if(options.Length>0)field.SelectedIndex=0;
        Row(field);
        return field;
    }

    private static Dictionary<string,object> Payload(params object[] pairs)
    {
        var body=new Dictionary<string,object>();
        for(int i=0;i<pairs.Length;i+=2)body.Add((string)pairs[i],pairs[i+1]);
        return body;
    }

    private static Dictionary<string,object> Child(Dictionary<string,object> data,string key)
    {
        object value;
        return data.TryGetValue(key,out value) ? value as Dictionary<string,object> : null;
    }

    private void Registration()
    {
        Page("赛事报名");
        var name=Input("队名");
        var size=Choice("人数","单人","双人","三人");
        var op=Choice("参赛干员",Operators);
        var matching=new CheckBox{Text="启用随机匹配",AutoSize=true,Checked=true};
        Row(matching);
        object id=null;
        var save=Button("保存报名",()=>Run(async()=>{
            var body=Payload("team",size.Text,"operator",op.Text,"matching",matching.Checked);
            if(!String.IsNullOrWhiteSpace(name.Text)) body["teamName"]=name.Text.Trim();
            await Request("/api/registration",body);
            BeginInvoke((Action)Registration);
        }));
        var cancel=Button("取消报名",()=>Run(async()=>{
            if(MessageBox.Show(this,"确认取消此次报名？","取消报名",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
            await Request("/api/registration",Payload("action","cancel","id",id));
            BeginInvoke((Action)Registration);
        }));
        save.Enabled=cancel.Enabled=false;
        Actions(save,cancel,Button("我的队伍",Teams),Button("返回首页",Home));
        Run(async()=>{
            var data=await Request("/api/registration");
            var registration=Child(data,"registration");
            var team=Child(data,"team");
            status.Text=registration==null?"尚未报名":"当前状态："+Value(registration,"status");
            if(registration!=null)
            {
                id=registration["id"];size.SelectedItem=Value(registration,"team");op.SelectedItem=Value(registration,"operator");
            }
            if(team!=null){name.Text=Value(team,"name");matching.Checked=Flag(team,"matching");}
            save.Enabled=Flag(data,"editable") && Value(user,"role")!="admin" && Value(user,"role")!="judge";
            cancel.Enabled=id!=null && Flag(data,"canCancel");
        });
    }

    private void Teams()
    {
        Page("我的队伍");
        var members=Grid("队员","UID","干员");
        var invites=Grid("邀请我的队伍","队长");
        var op=Choice("参赛干员",Operators);
        var uid=Input("邀请队友 UID（多个用逗号分隔）");
        Func<Dictionary<string,object>,Task> change=async body=>{
            await Request("/api/community/team",body); BeginInvoke((Action)Teams);
        };
        Actions(Button("报名",Registration),Button("招募大厅",Recruitment),Button("返回首页",Home));
        Actions(Button("保存干员",()=>Run(()=>change(Payload("action","operator","operator",op.Text)))),
            Button("邀请队友",()=>Run(()=>change(Payload("action","invite","uids",SplitIds(uid.Text))))),
            Button("接受邀请",()=>Selected(invites,item=>Run(()=>change(Payload("action","accept","team",Value(item,"id"),"operator",op.Text))))),
            Button("拒绝邀请",()=>Selected(invites,item=>Run(()=>change(Payload("action","decline","team",Value(item,"id")))))));
        Run(async()=>{
            var data=await Request("/api/community/team");
            var team=Child(data,"team");status.Text=team==null?"尚未加入队伍。":Value(team,"name");
            if(team!=null)Populate(members,Rows(team,"members"),"nickname","uid","operator");
            Populate(invites,Rows(data,"invitations"),"name","captainNickname");
        });
    }

    private static string[] SplitIds(string text)
    {
        return text.Split(new[]{',','，',' ','\n'},StringSplitOptions.RemoveEmptyEntries);
    }

    private void Recruitment()
    {
        Page("队友招募");
        var grid=Grid("队伍","队长","UID","当前人数","队伍人数");
        Func<Task> refresh=async()=>{
            var data=await Request("/api/community/recruitment");
            status.Text=Flag(data,"available")?"报名期招募大厅":"招募已关闭。";
            Populate(grid,Rows(data,"listings"),"name","nickname","uid","members","size");
        };
        Actions(Button("刷新",()=>Run(refresh)),Button("发布我的招募",()=>Run(async()=>{await Request("/api/community/recruitment",Payload("action","publish"));await refresh();})),
            Button("撤下我的招募",()=>Run(async()=>{await Request("/api/community/recruitment",Payload("action","remove"));await refresh();})),
            Button("我的队伍",Teams),Button("返回首页",Home));
        Run(refresh);
    }

    private void Profile(string uid)
    {
        Page("用户主页");
        var find=Input("平台 UID");find.Text=uid;
        var info=new RichTextBox{ReadOnly=true,BackColor=Color.White};
        Row(info,true);
        var grid=Grid("文章","作者");
        bool followed=false;
        Actions(Button("查询",()=>Profile(find.Text.Trim())),Button("返回首页",Home));
        if(user!=null && uid!=Value(user,"uid"))
            Actions(Button("切换关注",()=>Run(async()=>{
                await Request("/api/feed/follow",Payload("uid",uid,"following",!followed));BeginInvoke((Action)(()=>Profile(uid)));
            })),Button("申请好友",()=>Run(async()=>{await Request("/api/community/friends",Payload("action","request","uid",uid));status.Text="好友申请已发送。";})));
        OpenRows(grid,row=>Post(Value(row,"id")));
        Run(async()=>{
            var data=await Request("/api/community/profile?uid="+Uri.EscapeDataString(uid));
            var p=Child(data,"profile"); if(p==null)return;
            followed=Flag(p,"following");
            info.Text=Value(p,"nickname")+"　UID "+Value(p,"uid")+"\r\n等级 "+Value(p,"level")+"　经验 "+Value(p,"xp")+"\r\n粉丝 "+Value(p,"followersCount")+"　关注 "+Value(p,"followingCount");
            Populate(grid,Rows(await Request("/api/feed?author="+Uri.EscapeDataString(uid)),"posts"),"body","nickname");
        });
    }

    private void NewGroup()
    {
        Page("创建群聊");
        var name=Input("群名");var ids=Input("邀请成员 UID（用逗号分隔）");
        Actions(Button("创建",()=>Run(async()=>{
            var result=await Request("/api/groups",Payload("name",name.Text,"uids",SplitIds(ids.Text)));
            BeginInvoke((Action)(()=>Chat(Convert.ToInt64(result["id"]),name.Text)));
        })),Button("返回群聊",Groups));
    }

    private void GroupInvites()
    {
        Page("入群邀请");
        var grid=Grid("群名","群号","邀请人");
        Func<Task> refresh=async()=>Populate(grid,Rows(await Request("/api/groups/invitations"),"invitations"),"name","groupNo","inviter");
        foreach(string action in new[]{"accept","decline"})
            Actions(Button(action=="accept"?"接受邀请":"拒绝邀请",()=>Selected(grid,row=>Run(async()=>{
                await Request("/api/groups/invitations",Payload("id",Value(row,"id"),"action",action));
                await refresh();
            }))));
        Actions(Button("返回群聊",Groups));Run(refresh);
    }

    private void GroupInfo(long id)
    {
        Page("群资料");
        var grid=Grid("昵称","UID","群内昵称");
        var alias=Input("我的群内昵称");var invite=Input("邀请成员 UID");
        Actions(Button("保存昵称",()=>Run(async()=>{await Request("/api/groups/settings",Payload("id",id,"alias",alias.Text));status.Text="已保存。";})),
            Button("邀请入群",()=>Run(async()=>{await Request("/api/groups/invite",Payload("id",id,"uids",SplitIds(invite.Text)));status.Text="邀请已发送。";})),Button("返回群聊",Groups));
        Run(async()=>{
            var data=await Request("/api/groups/detail?id="+id);var group=Child(data,"group");
            status.Text=Value(group,"name")+"　群号 "+Value(group,"groupNo")+"　"+Value(group,"announcement");
            alias.Text=Value(group,"myAlias");Populate(grid,Rows(data,"members"),"nickname","uid","alias");
        });
    }
}
