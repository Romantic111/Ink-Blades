using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed partial class MainWindow
{
    private const string ReviewApi = "/review/api/";
    private void Workspace()
    {
        Run(async()=>{
            var me=await Request(ReviewApi+"me");
            string role=Value(me,"role");
            if(role=="member") {status.Text="赛事报名通过审核后可进入工作台。";return;}
            if(role=="admin") BeginInvoke((Action)Admin);
            else if(role=="judge") BeginInvoke((Action)Judge);
            else if(role=="player") BeginInvoke((Action)Player);
            else status.Text="当前账号尚无赛事角色。";
        });
    }

    private void Player()
    {
        Page("选手工作台");
        Actions(Button("返回首页",Home),Button("刷新赛事",Player),Button("申诉",Appeals));
        var position=Choice("本轮可移动格位");
        var tasks=Grid("题型","题目","物资");
        var skill=Input("技能文本");var explanation=Input("设计说明");var example=Input("设计思路");
        var state=new Dictionary<string,object>();
        object[] assignments=new object[0];
        tasks.SelectionChanged+=delegate{
            if(tasks.CurrentRow==null || tasks.CurrentRow.Tag==null)return;
            string kind=Value(tasks.CurrentRow.Tag,"kind");
            object entry=assignments.FirstOrDefault(x=>Value(x,"kind")==kind && Value(x,"round")==Value(state,"round"));
            skill.Text=Value(entry,"skill");explanation.Text=Value(entry,"explanation");example.Text=Value(entry,"example");
        };
        var move=Button("预选移动",()=>Run(async()=>{
            if(position.SelectedItem==null)return;
            await Request(ReviewApi+"gameMove",Payload("cell",position.Text,"round",state["round"]));
            status.Text="已预选 "+position.Text;
        }));
        var submit=Button("保存投稿",()=>Selected(tasks,row=>Run(async()=>{
            await Request(ReviewApi+"submit",Payload("kind",Value(row,"kind"),"round",state["round"],
                "skill",skill.Text,"explanation",explanation.Text,"example",example.Text));
            status.Text="投稿已保存。";
        })));
        move.Enabled=submit.Enabled=false;
        Actions(move,submit);
        Run(async()=>{
            state=await Request(ReviewApi+"gameStatus");
            assignments=Rows(await Request(ReviewApi+"player"),"assignments");
            status.Text="第 "+Value(state,"round")+" 轮　"+Value(state,"phase")+"　位置 "+Value(state,"cell")+"　资金 "+Value(state,"cash");
            position.Items.AddRange(Rows(state,"allowed"));if(position.Items.Count>0)position.SelectedIndex=0;
            move.Enabled=Value(state,"phase")=="move" && position.Items.Count>0;
            Populate(tasks,Rows(state,"questions"),"kind","prompt","cash");
            submit.Enabled=Value(state,"phase")=="submission" && tasks.Rows.Count>0;
            if(tasks.Rows.Count>0) { tasks.ClearSelection(); tasks.CurrentCell=tasks.Rows[0].Cells[0];
                object entry=assignments.FirstOrDefault(x=>Value(x,"kind")==Value(tasks.Rows[0].Tag,"kind") && Value(x,"round")==Value(state,"round"));
                skill.Text=Value(entry,"skill");explanation.Text=Value(entry,"explanation");example.Text=Value(entry,"example"); }
        });
    }

    private void Appeals()
    {
        Page("赛事申诉");
        var round=Input("轮次");var kind=Choice("复核类型","评分","移动","结算");var reason=Input("情况说明");
        var grid=Grid("轮次","类型","说明","回复");
        Func<Task> refresh=async()=>Populate(grid,Rows(await Request(ReviewApi+"gameAppeals"),"appeals"),"round","kind","body","reply");
        Actions(Button("提交申诉",()=>Run(async()=>{
            int r;if(!int.TryParse(round.Text,out r)||r<1){status.Text="请输入有效轮次。";return;}
            await Request(ReviewApi+"gameAppeal",Payload("round",r,"kind",kind.Text,"body",reason.Text));
            reason.Clear();await refresh();
        })),Button("返回工作台",Workspace));
        Run(refresh);
    }

    private void Judge()
    {
        Page("评委工作台");Actions(Button("返回首页",Home),Button("刷新",Judge));
        var grid=Grid("轮次","格位","作品编号","评审状态");
        OpenRows(grid,Score);
        Run(async()=>Populate(grid,Rows(await Request(ReviewApi+"review"),"entries"),"round","cell","code","decision"));
    }

    private void Score(object entry)
    {
        Page("作品评审 · "+Value(entry,"code"));
        var details=new RichTextBox{ReadOnly=true,BackColor=Color.White,Text=String.Join("\r\n\r\n",
            new[]{"prompt","skill","explanation","example"}.Select(k=>Value(entry,k)))};
        Row(details,true);
        var verdict=Choice("评审结论","合格","不合格");verdict.SelectedIndex=Value(entry,"decision")=="disqualified"?1:0;
        var basis=Input("基础分（0–10）");basis.Text=Value(entry,"base");
        var spirit=Input("豪意值（−2 至 2）");spirit.Text=Value(entry,"spirit");if(spirit.Text=="")spirit.Text="0";
        var note=Input("评语");note.Text=Value(entry,"comment");
        Actions(Button("保存评审",()=>Run(async()=>{
            decimal b=0,s=0;if(verdict.SelectedIndex==0 && (!decimal.TryParse(basis.Text,out b)||!decimal.TryParse(spirit.Text,out s))) {status.Text="请填写有效的分数。";return;}
            await Request(ReviewApi+"score",Payload("code",Value(entry,"code"),"decision",verdict.SelectedIndex==0?"qualified":"disqualified","base",b,"spirit",s,"comment",note.Text));
            BeginInvoke((Action)Judge);
        })),Button("返回列表",Judge));
    }

    private void Admin()
    {
        Page("主办工作台");Actions(Button("返回首页",Home),Button("赛事控制",GameControl),Button("题库",QuestionBank));
        var grid=Grid("报名编号","昵称","队伍","干员","状态");
        Func<Task> refresh=async()=>Populate(grid,Rows(await Request(ReviewApi+"registrations"),"registrations"),"id","nickname","team","operator","status");
        foreach(string verdict in new[]{"approved","rejected"})
        {
            string title=verdict=="approved"?"通过报名":"拒绝报名";
            Actions(Button(title,()=>Selected(grid,row=>Run(async()=>{
                if(MessageBox.Show(this,"确认"+title+"："+Value(row,"nickname")+"？",title,MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
                await Request(ReviewApi+"registrationDecision",Payload("id",Value(row,"id"),"decision",verdict));await refresh();
            }))));
        }
        Run(refresh);
    }

    private void GameControl()
    {
        Page("赛事控制");
        var match=Input("比赛局号");match.Text="1";
        var phase=new Label{AutoSize=true};Row(phase);
        Dictionary<string,object> current=null;
        Func<Task> refresh=async()=>{
            current=null;
            current=await Request(ReviewApi+"gameStatus?match="+Uri.EscapeDataString(match.Text.Trim()));
            phase.Text="第 "+Value(current,"match")+" 局　轮次 "+Value(current,"round")+"　阶段 "+Value(current,"phase");
        };
        Actions(Button("查询",()=>Run(refresh)),Button("返回主办工作台",Admin));
        foreach(var pair in new[]{new[]{"确认开赛","gameStart"},new[]{"锁定本轮投稿","lock"},new[]{"结算本轮","gameSettle"},new[]{"进入下一轮","gameNext"},new[]{"公示赛事成绩","gamePublish"}})
        {
            Actions(Button(pair[0],()=>Run(async()=>{
                if(current==null||Value(current,"match")!=match.Text.Trim()){status.Text="请先查询所选赛事。";return;}
                if(MessageBox.Show(this,phase.Text+"\r\n确认执行“"+pair[0]+"”？",pair[0],MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
                var payload=Payload();if(pair[1]=="lock")payload["round"]=current["round"];
                if(pair[1]=="gameSettle"||pair[1]=="gameNext"){payload["round"]=current["round"];payload["match"]=current["match"];}
                await Request(ReviewApi+pair[1],payload);await refresh();
            })));
        }
        Run(refresh);
    }

    private void QuestionBank()
    {
        Page("赛事题库");
        var fields=new Dictionary<string,RichTextBox>();
        var tabs=new TabControl();Row(tabs,true);
        foreach(string rarity in new[]{"紫","金","红"}){
            var tab=new TabPage(rarity+"色题目（每行一道）");var field=new RichTextBox{Dock=DockStyle.Fill};
            tab.Controls.Add(field);tabs.TabPages.Add(tab);fields.Add(rarity,field);
        }
        var min=Input("行动报酬下限");var max=Input("行动报酬上限");
        var save=Button("保存题库",()=>Run(async()=>{
            var payload=Payload();
            foreach(var item in fields)payload[item.Key]=item.Value.Text;
            decimal v;
            foreach(var pair in new[]{new[]{ "minimum",min.Text },new[]{"maximum",max.Text}}){
                if(pair[1]=="")payload[pair[0]]=null;
                else if(decimal.TryParse(pair[1],out v))payload[pair[0]]=v;
                else {status.Text="报酬须为数字。";return;}
            }
            if(MessageBox.Show(this,"确认保存当前题库及报酬？","题库",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
            await Request(ReviewApi+"saveQuestionBank",payload);status.Text="题库已保存。";
        }));
        save.Enabled=false;Actions(save,Button("返回主办工作台",Admin));
        Run(async()=>{
            var data=await Request(ReviewApi+"questionBank");var rows=Rows(data,"questions");
            foreach(var item in fields)item.Value.Lines=rows.Where(x=>Value(x,"rarity")==item.Key).Select(x=>Value(x,"prompt")).ToArray();
            var reward=Child(data,"reward");min.Text=Value(reward,"minimum");max.Text=Value(reward,"maximum");save.Enabled=true;
        });
    }
}
