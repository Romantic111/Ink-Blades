<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { BookOpen, Download } from 'lucide-vue-next';
import { getApiBaseUrl } from '@/adapters/http';
import { openExternalUrl } from '@/adapters/opener';
import { isTauri } from '@/adapters/runtime';
import SailingToc from '@/components/leibox/sailing-toc/SailingToc.vue';
import AppButton from '@/components/ui/AppButton.vue';

interface RuleSection {
  id: string;
  no: string;
  title: string;
  paragraphs: Array<{ label?: string; text: string }>;
}

const activeAnchor = ref('rule-1');

const sections: RuleSection[] = [
  {
    id: 'rule-1',
    no: '01',
    title: '报名与组队',
    paragraphs: [
      {
        label: '队伍',
        text: '单三、双三、三三分别按 1 人、2 人、3 人计算。每局 6–8 队，无总人数限制。每队由队长提交一次报名，队友通过平台 UID 接受邀请，或由系统随机匹配。开赛时系统保留原队伍并随机分局，能凑齐至少 6 队的对局立即开启，剩余队伍继续等待。同队从同一出生点出发，个人独立移动、投稿、记账和撤离。',
      },
      {
        label: '干员',
        text: '报名时每人选一名干员，开赛后锁定。队内干员不可重复，不同队伍可以选同一干员。',
      },
      {
        label: '赛程',
        text: '共 30 轮。赛图标明出生点、可通行连线、物资点、闸点、撤离点和瞭望台。第 30 轮结束后，仍未撤离者的带出金额为 0。',
      },
    ],
  },
  {
    id: 'rule-2',
    no: '02',
    title: '移动和投稿',
    paragraphs: [
      {
        label: '移动',
        text: '每轮选格时间由主办设置。选手出生后首次选格需确认落点，确认后无法改选，可立即查看题目并投稿。后续轮次可预选当前格或可通行格，截止统一结算。逾期未选留在原格。当轮无落点提交时，不计为主动行动。',
      },
      {
        label: '投稿',
        text: '仅在出生后第一次主动行动、与敌队同格、落在大保险格、落在或留在瞭望台、到达或留在可救援队友所在格、或选择拉闸时须提交设计。同格同轮共用格位题。选择拉闸会另外获得一道独立闸题，需要单独投稿。提交技能文本、设计说明和设计思路，锁稿前可以修改。',
      },
      {
        label: '抽题',
        text: '大保险格为 F1、K2、E4、F4、G4、E5、G5、E6，每格一道固定题，开局后本局选手均可查看。出生后首次主动行动按选手从本局剩余题库单独抽题，同一局首步题互不重复，同格也分别发题。之后普通格因遇敌、瞭望或救援触发投稿时，同格同轮共用题目。已抽题目退出本局剩余题库，用尽时由主办补题后继续。',
      },
      {
        label: '行动报酬',
        text: '首步题作品评审合格后，按本人题级发放首步资金，紫题 5w、金题 10w、红题 50w。后续主动行动按主办设置的区间随机发放行动报酬。',
      },
      {
        label: '弃权',
        text: '逾期、空稿、抄袭或明显偏题按弃权处理。撞格后不能换格或跳过对决直接撤离。弃权者失去当轮拉闸、救援、撤离和瞭望资格。',
      },
    ],
  },
  {
    id: 'rule-3',
    no: '03',
    title: '每轮结算顺序',
    paragraphs: [
      {
        text: '系统依次处理落点锁定、发放行动报酬、触发投稿、匿名评审、评审现金与搜索、对决及濒死淘汰、救援与闸门及撤离操作，最后向仍在场且有资格的选手发放侦察情报。',
      },
    ],
  },
  {
    id: 'rule-4',
    no: '04',
    title: '评审现金与搜索',
    paragraphs: [
      {
        label: '评审现金',
        text: '每名评委采用 10 分制，所有评委的分数相加即为基础评审总分。独占与撞格均可取得评审现金，每 1 分增加 1w。例如五名评委给出 1、2、3、7、8 分，合计增加 21w。威龙的豪意值单独计入对决分。',
      },
      {
        label: '物资奖励',
        text: '紫题 5w，金题 10w，红题 50w，非洲之心 1314w。主办把题目分别粘贴到紫、金、红题库。开局抽取八道大保险题和两道独立拉闸题。本局已分配的题目不会重复抽取。',
      },
      {
        label: '领取规则',
        text: '同一物资点有多人命中时，由基础评审总分最高者领取。每格每项物资奖励限领一次，领取后标为「已搜」。',
      },
      {
        label: '非洲之心',
        text: '全场唯一，需同时满足主办封存的四项条件。同轮多格命中时，由基础评审总分最高者领取，同分按本轮优先顺序判定。正式条件在终局复核后公示。',
      },
    ],
  },
  {
    id: 'rule-5',
    no: '05',
    title: '对决排名与胜方',
    paragraphs: [
      {
        label: '排名',
        text: '同格有两支或以上队伍的可行动选手时，按个人对决分排名。对决分为基础评审总分，威龙另计豪意值。同分先比较基础评审总分，再比较本轮优先顺序。赛前抽出全场顺序，每轮循环把第一顺位移到末位。',
      },
      {
        label: '濒死人数',
        text: '排名后半进入濒死，人数向下取整。3 人倒 1 人，4 人倒 2 人，同队成员也可能一起落入后半。弃权者排在合格稿之后。有合格稿时，先判全部弃权者濒死，再从合格者末位补足后半名额。弃权人数达到或超过名额时，合格者均保留行动资格。全员弃权时无人获胜，也不判濒死。',
      },
      {
        label: '胜方',
        text: '结算后，若同格只剩一支队伍还有能行动的合格投稿者，该队获胜，队内排名最高者为胜方代表。若仍有多队能行动，该格本轮无胜方。下一轮可选择留格或离开。',
      },
      {
        label: '对决现金',
        text: '普通落败和进入濒死不扣现金。正式淘汰时才转移全部现金，包括当轮已到账的评审与搜索奖励。',
      },
    ],
  },
  {
    id: 'rule-6',
    no: '06',
    title: '濒死救援与淘汰',
    paragraphs: [
      {
        label: '濒死',
        text: '濒死者停在原格，不能移动、交稿、拉闸或撤离。倒地时没有能行动且仍在场的队友，立即淘汰。等待期间失去最后一名可救援队友，也立即淘汰。',
      },
      {
        label: '救援',
        text: '倒地后的两轮内可获救。例如第 10 轮倒地，可在第 11 或 12 轮获救。救援者须到达或留在该格，完成该格的强制投稿并取得合格结果，且该格从落点锁定到对决结算都没有能行动的敌队选手。操作阶段一名队友可救起一人，获救者下一轮恢复行动。期限内未获救者在最后一轮操作阶段结束时淘汰。',
      },
      {
        label: '现金归属',
        text: '击倒者为倒地当轮同格、排名高于濒死者、结算后仍能行动的敌队合格投稿者。淘汰时由这些击倒者均分余额，余数按倒地当轮排名分配。没有符合条件的击倒者时，余额作废。',
      },
    ],
  },
  {
    id: 'rule-7',
    no: '07',
    title: '干员技能',
    paragraphs: [
      { label: '威龙', text: '评委匿名为合格稿另填 −2 至 +2 分豪意值，由评委按个人审美给分。系统仅将威龙的豪意值加入其对决分。' },
      { label: '骇爪', text: '麦晓雯（骇爪）在轮末仍在场时，系统从非洲之心的四条条件中随机发给本人一条原句。每轮抽取一次，线索可能重复。' },
      { label: '乌鲁鲁', text: '敌队最后一名成员被淘汰时，若乌鲁鲁是该成员登记的击倒者之一，且击倒发生在普通撤离点或丢包点的一步相邻格，可额外获得 88w。同一敌队只发一次。多人符合时，由击倒当轮排名最高的乌鲁鲁领取。' },
      { label: '蜂医', text: '可沿两条连续连线走两格，每一步都必须缩短到丢包点的最短步数。只按最终落点投稿和结算，中途不搜索也不触发撞格。丢包名额用掉后恢复为一格。' },
    ],
  },
  {
    id: 'rule-8',
    no: '08',
    title: '瞭望情报',
    paragraphs: [
      {
        text: '瞭望台设在中控 F1、码头 E6 和东区吊桥 G7。到达或主动留在瞭望台触发格位题。同格已有大保险题时，共用该格题目。选手须落在瞭望格并提交合格设计。独占时仍能行动且满足使用条件的选手可使用，撞格时仅胜方仍能行动的合格投稿者可用。',
      },
      {
        text: '赛前高亮覆盖范围。东区吊桥瞭望台覆盖桥面、两端引道及码头上桥口。情报显示本轮结束时覆盖区内仍在场选手的位置及比赛 ID，仅向有资格的选手发放，可以转告队友。',
      },
    ],
  },
  {
    id: 'rule-9',
    no: '09',
    title: '拉闸与普通撤离',
    paragraphs: [
      {
        label: '拉闸资格',
        text: '蓝室 G3 和离心机室 E5 各一闸。选格结算后，到达闸点的选手可选择拉闸。只有本人确认拉闸后，系统才向该选手显示独立拉闸题，并要求另交一份设计。E5 有两道题，一道公开的大保险题，一道确认拉闸后才显示的拉闸题。首次抵达时先按首步规则发题，独立拉闸题仍需另行触发。',
      },
      {
        label: '开放窗口',
        text: '两闸可跨轮完成，也可由不同队伍拉下。第二闸拉下后三轮，在该轮结算后开放 F6 拉闸撤离点。例如第 8 轮拉第一闸、第 11 轮拉第二闸，第 14 轮结算后开放。开启下一轮时窗口关闭、双闸复位。第 27 轮是最后能开启有效窗口的轮次。',
      },
      {
        label: '撤离资格',
        text: '在开放窗口内，仍能行动且位于 F6 的选手可点击撤离，余额锁定并退出后续行动。普通撤离不限人数，队员分别决定。濒死者不能撤离。',
      },
    ],
  },
  {
    id: 'rule-10',
    no: '10',
    title: '丢包撤离',
    paragraphs: [
      {
        label: '开放和申请',
        text: '第 9 轮起开放，无须拉闸，每局限 1 人。独占时，仍能行动者可申请。撞格时，仅胜方中仍能行动的合格投稿者可申请。丢包格本身不额外触发强制投稿。',
      },
      {
        label: '名额和带出',
        text: '系统在申请截止后统一比较丢包点当轮作品的基础评审总分，同分按本轮优先顺序。获选者带出结算余额的 50%，其余作废。名额用掉后该点关闭，其他队友可以继续参赛。',
      },
    ],
  },
  {
    id: 'rule-11',
    no: '11',
    title: '奖金与公示复核',
    paragraphs: [
      {
        label: '奖金',
        text: '按个人实际带出金额兑换，100w 局内现金兑人民币 1 元。例如带出 6666w，奖金为 66.66 元。同队成员分别结算，在「赛事成绩」同时提供个人榜和小队带出总额榜。',
      },
      {
        label: '公示与复核',
        text: '平台与客户端统一负责报名、组队、选干员、移动、投稿、匿名评审、现金流水、侦察、拉闸和撤离。每轮可在工作台查看本人评分及流水、已搜物资和撤离窗口，并可提交评分记录、移动或结算复核。终局复核完成后公布奖金名单与隐藏条件。',
      },
    ],
  },
];

function scrollToRule(id: string): void {
  activeAnchor.value = id;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const tocItems = sections.map((item) => ({
  id: item.id,
  label: `${item.no} ${item.title}`,
}));

const tocOptions = computed(() => ({
  title: '规则目录',
  items: tocItems,
  activeId: activeAnchor.value,
  onSelect: (id: string) => scrollToRule(id),
}));

let sectionObserver: IntersectionObserver | null = null;

onMounted(() => {
  if (typeof IntersectionObserver === 'undefined') return;
  sectionObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((e) => e.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]?.target?.id) {
        activeAnchor.value = visible[0].target.id;
      }
    },
    { rootMargin: '-12% 0px -65% 0px', threshold: 0.05 }
  );
  for (const sec of sections) {
    const el = document.getElementById(sec.id);
    if (el) sectionObserver.observe(el);
  }
});

onUnmounted(() => {
  sectionObserver?.disconnect();
  sectionObserver = null;
});

function downloadRulesDocx(): void {
  if (isTauri()) {
    const base = getApiBaseUrl();
    void openExternalUrl(`${base}/client-hot/competition-rules.docx`);
    return;
  }
  const link = document.createElement('a');
  link.href = './competition-rules.docx';
  link.download = '三角D行动比赛细则.docx';
  link.click();
}
</script>

<template>
  <div class="space-y-[var(--space-2)]">
    <section class="flex flex-wrap items-center justify-between gap-[var(--space-2)] rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)]">
      <div class="space-y-1">
        <div class="flex items-center gap-2">
          <BookOpen class="size-5 text-accent" />
          <h2 class="m-0 text-[length:var(--text-lg)] font-bold text-ink-1">比赛规则细则（共 11 节）</h2>
        </div>
        <p class="m-0 text-[length:var(--text-sm)] text-ink-2">
          选手每轮在赛图移动并按落点完成三国杀设计；同格有敌队进入对决，成功撤离后按实际带出金额兑换奖金。
        </p>
      </div>
      <AppButton variant="secondary" size="sm" @click="downloadRulesDocx">
        <Download class="size-4" />
        <span>下载 Word 版</span>
      </AppButton>
    </section>

    <div class="grid gap-[var(--space-2)] lg:grid-cols-[220px_1fr]">
      <!-- 规则目录：桌面端使用帆船动态导航目录，移动端保留横向快捷条 -->
      <aside class="h-fit rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-2)] lg:sticky lg:top-[var(--space-2)]">
        <div class="hidden lg:block" data-testid="rules-sailing-toc">
          <SailingToc :options="tocOptions" />
        </div>
        <div class="mb-1.5 text-[length:var(--text-xs)] font-semibold text-ink-3 lg:hidden">规则目录</div>
        <div class="flex flex-row gap-1 overflow-x-auto lg:hidden">
          <button
            v-for="item in sections"
            :key="item.id"
            type="button"
            class="shrink-0 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[length:var(--text-xs)] font-medium transition-colors cursor-pointer"
            :class="activeAnchor === item.id ? 'bg-accent-soft text-accent' : 'text-ink-2 hover:bg-subtle hover:text-ink-1'"
            @click="scrollToRule(item.id)"
          >
            {{ item.no }} {{ item.title }}
          </button>
        </div>
      </aside>

      <!-- 正文卡片 -->
      <div class="space-y-[var(--space-2)]">
        <section
          v-for="sec in sections"
          :id="sec.id"
          :key="sec.id"
          class="rounded-[var(--radius-md)] border border-line bg-surface p-[var(--space-3)] space-y-[var(--space-1)]"
        >
          <h3 class="m-0 flex items-center gap-2 text-[length:var(--text-md)] font-bold text-ink-1">
            <span class="rounded-[var(--radius-sm)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] text-accent font-[family-name:var(--font-mono)]">
              {{ sec.no }}
            </span>
            <span>{{ sec.title }}</span>
          </h3>
          <div class="space-y-[var(--space-1)] pt-1">
            <p
              v-for="(p, idx) in sec.paragraphs"
              :key="idx"
              class="m-0 text-[length:var(--text-sm)] leading-[var(--leading-md)] text-ink-2"
            >
              <strong v-if="p.label" class="mr-1.5 text-ink-1">{{ p.label }}：</strong>
              <span>{{ p.text }}</span>
            </p>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
