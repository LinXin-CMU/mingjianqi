/** Current JX3BOX standard-client talent adaptations: v20261030, 苍生铸世. */
const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};
export const TALENT_SOURCE_VERSION = 'v20261030';
export const TALENT_SOURCE_NAME = '苍生铸世';
export const TALENT_SOURCE_URL = 'https://data.jx3box.com/talent/std/v20261030.json';
export const TALENT_BOOKS = deepFreeze({
  "zixia": {
    "core": [
      {
        "id": "zixia_18694",
        "name": "洞渊",
        "description": "四象出招后少等1刻；两仪伤害提高8。",
        "skillMods": {
          "zixia_sixiang": {
            "timeCost": -1
          },
          "zixia_liangyi": {
            "power": 8
          }
        },
        "sourceId": "18694",
        "sourceTalent": "洞渊",
        "sourceName": "洞渊",
        "sourceRole": "紫霞功",
        "sourceLevel": 1,
        "sourceDescription": "“飞剑”不再主动飞出。“四象轮回”运功时间减少0.5秒。“两仪化形”命中敌人时，将根据消耗气点数驱动飞剑打击敌人，造成额外伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2928,
        "adaptation": "保留四象提速与两仪追加打击；飞剑与气点合并为两仪固定额外伤害。"
      },
      {
        "id": "zixia_26684",
        "name": "若冲",
        "description": "四象伤害提高20，但出招后多等1刻，并获得3刻冷却。",
        "skillMods": {
          "zixia_sixiang": {
            "power": 20,
            "timeCost": 1
          }
        },
        "skillSet": {
          "zixia_sixiang": {
            "cooldown": 3
          }
        },
        "sourceId": "26684",
        "sourceTalent": "若冲",
        "sourceName": "若冲",
        "sourceRole": "紫霞功",
        "sourceLevel": 1,
        "sourceDescription": "“太极无极”不再续气，调息时间提高至9秒，每道剑气都将造成混元性内功伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 16194,
        "adaptation": "将太极无极改为有冷却强剑气的分支，合入现有普通输出四象；资源代价改为恢复与冷却。"
      },
      {
        "id": "zixia_18679",
        "name": "浮生",
        "description": "两仪主目标伤害降低8、冷却延长2刻，额外对其相邻敌人各造成20伤害。",
        "skillMods": {
          "zixia_liangyi": {
            "power": -8,
            "cooldown": 2
          }
        },
        "effect": {
          "splash": {
            "skill": "zixia_liangyi",
            "radius": 1,
            "power": 20
          }
        },
        "sourceId": "18679",
        "sourceTalent": "浮生",
        "sourceName": "浮生",
        "sourceRole": "紫霞功",
        "sourceLevel": 1,
        "sourceDescription": "“六合独尊”运功1.5秒之后，在目标点形成“八方剑域”效果，区域内最多6个目标每0.6秒受到81-81点(+[2.6354*最终混元内功攻击])混元性内功伤害，并降低80%移动速度，“八方剑域”持续3秒，同时命中多个玩家时则伤害递减，最多递减50%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 9530,
        "adaptation": "将六合独尊的剑域范围输出合入爆发格两仪；持续区域压缩为一次相邻伤害，不保留减速。"
      }
    ],
    "pool": [
      {
        "id": "zixia_5828",
        "name": "太牢",
        "description": "四象后6刻内，下一次两仪伤害提高12。",
        "effect": {
          "combo": {
            "trigger": "zixia_sixiang",
            "skill": "zixia_liangyi",
            "power": 12,
            "duration": 6
          }
        },
        "sourceId": "5828",
        "sourceTalent": "太牢",
        "sourceName": "太牢",
        "sourceRole": "紫霞功",
        "sourceLevel": 4,
        "sourceDescription": "施展“四象轮回”后10秒内下一个“两仪化形”伤害提高30%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2941,
        "adaptation": "保留原奇穴的主要收益，数值和时间按棋盘重设。"
      },
      {
        "id": "zixia_5823",
        "name": "心固",
        "description": "四象伤害提高4，出招后少等1刻，至少仍需1刻。",
        "skillMods": {
          "zixia_sixiang": {
            "timeCost": -1,
            "power": 4
          }
        },
        "sourceId": "5823",
        "sourceTalent": "心固",
        "sourceName": "心固",
        "sourceRole": "紫霞功",
        "sourceLevel": 5,
        "sourceDescription": "“四象轮回”可移动施展，运功时间减少0.25秒，命中目标时额外获得1.5格气。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2023,
        "adaptation": "保留四象更快施展；额外回气压缩为少量固定伤害，使洞渊提速分支也有收益。"
      },
      {
        "id": "zixia_18798",
        "name": "玄通",
        "description": "九转归一的施放距离增加1格。",
        "skillMods": {
          "zixia_jiuzhuan": {
            "range": 1
          }
        },
        "sourceId": "18798",
        "sourceTalent": "玄通",
        "sourceName": "玄通",
        "sourceRole": "紫霞功",
        "sourceLevel": 7,
        "sourceDescription": "“九转归一”施展距离增加8尺，成功击退敌人时，使其无法施展轻功招式，持续3秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 27085,
        "adaptation": "保留原奇穴的主要收益，数值和时间按棋盘重设。"
      },
      {
        "id": "zixia_21712",
        "name": "羽化",
        "description": "九转归一冷却缩短2刻。",
        "skillMods": {
          "zixia_jiuzhuan": {
            "cooldown": -2
          }
        },
        "sourceId": "21712",
        "sourceTalent": "羽化",
        "sourceName": "羽化",
        "sourceRole": "紫霞功",
        "sourceLevel": 7,
        "sourceDescription": "“九转归一”变为2层充能招式，调息时间增加3秒，击退中的目标如果碰撞障碍并成功眩晕后则造成2-3点(+[1.5833*最终混元内功攻击])混元性内功伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 11855,
        "adaptation": "将两层充能压缩为更频繁使用；不新增碰撞眩晕。"
      },
      {
        "id": "zixia_5844",
        "name": "心眼",
        "description": "镇山河的气场扩大为21格，施放时自己恢复8生命。",
        "skillMods": {
          "zixia_zhenshanhe": {
            "radius": 1
          }
        },
        "sourceId": "5844",
        "sourceTalent": "心眼",
        "sourceName": "心眼",
        "sourceRole": "紫霞功",
        "sourceLevel": 7,
        "sourceDescription": "“镇山河”效果范围提高至6尺，受到无法施展内功招式和缴械效果时也可以施展，自身若处于“镇山河”当中，每秒将恢复自身5%气血最大值。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2943,
        "adaptation": "保留山河扩大范围与自身恢复；原圈内逐秒自疗压缩为施放时一次恢复，因此搭配仅保护自己的霜寒时仍有自疗收益。",
        "effect": {
          "healAfter": {
            "skill": "zixia_zhenshanhe",
            "target": "self",
            "power": 8
          }
        }
      },
      {
        "id": "zixia_14834",
        "name": "抱阳",
        "description": "破苍穹持续时间增加4刻。",
        "skillMods": {
          "zixia_pocangqiong": {
            "duration": 4
          }
        },
        "sourceId": "14834",
        "sourceTalent": "抱阳",
        "sourceName": "抱阳",
        "sourceRole": "紫霞功",
        "sourceLevel": 7,
        "sourceDescription": "“破苍穹”气场持续时间增加12秒，对自身的增益效果提高100%，范围内施展“四象轮回”“两仪化形”会使飞剑持续时间增加6秒，至多50秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 7422,
        "adaptation": "保留气场延长；飞剑续时与自身加倍增益不另外加入。"
      },
      {
        "id": "zixia_5830",
        "name": "不移",
        "description": "蹑云后获得15%减伤，持续2刻。",
        "effect": {
          "guardAfter": {
            "skill": "shared_nieyun",
            "target": "self",
            "power": 15,
            "duration": 2
          }
        },
        "sourceId": "5830",
        "sourceTalent": "不移",
        "sourceName": "不移",
        "sourceRole": "紫霞功",
        "sourceLevel": 7,
        "sourceDescription": "“凭虚御风”闪避效果额外提高15%，持续时间增加3秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2932,
        "adaptation": "将凭虚御风的闪避延长合入通用轻功；概率闪避改为确定减伤。"
      },
      {
        "id": "zixia_6904",
        "name": "霜寒",
        "description": "镇山河改为只保护自己，冷却缩短3刻，持续3刻。",
        "skillMods": {
          "zixia_zhenshanhe": {
            "cooldown": -3
          }
        },
        "skillSet": {
          "zixia_zhenshanhe": {
            "type": "buff",
            "target": "self",
            "effect": "evasion",
            "range": 0,
            "power": 65,
            "duration": 3
          }
        },
        "sourceId": "6904",
        "sourceTalent": "霜寒",
        "sourceName": "霜寒",
        "sourceRole": "紫霞功",
        "sourceLevel": 3,
        "sourceDescription": "“镇山河”调息时间降低2分钟，效果只作用于自身，施展“镇山河”时清除自身“化生势”。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4570,
        "adaptation": "保留山河仅自身生效与更短冷却；不留下地面气场。"
      },
      {
        "id": "zixia_5802",
        "name": "解牛",
        "description": "两仪命中眩晕或封招中的目标，额外造成12伤害。",
        "effect": {
          "conditionalPower": {
            "skill": "zixia_liangyi",
            "controlled": true,
            "power": 12
          }
        },
        "sourceId": "5802",
        "sourceTalent": "解牛",
        "sourceName": "解牛",
        "sourceRole": "紫霞功",
        "sourceLevel": 3,
        "sourceDescription": "对被定身、锁足、眩晕的目标伤害提高35%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2929,
        "adaptation": "将对受控目标增伤集中在两仪；本作控制判定为眩晕或封招。"
      }
    ],
    "defaults": {
      "core": "zixia_18694",
      "pool": [
        "zixia_5828",
        "zixia_21712",
        "zixia_14834"
      ]
    }
  },
  "taixu": {
    "core": [
      {
        "id": "taixu_38539",
        "name": "无尤",
        "description": "三环伤害提高12；生太极持续缩短8刻、冷却延长2刻，并能抵挡推拉。",
        "skillMods": {
          "taixu_sanhuan": {
            "power": 12
          },
          "taixu_shengtaiji": {
            "duration": -8,
            "cooldown": 2
          }
        },
        "skillSet": {
          "taixu_shengtaiji": {
            "displacementImmune": true
          }
        },
        "sourceId": "38539",
        "sourceTalent": "无尤",
        "sourceName": "无尤",
        "sourceRole": "太虚剑意",
        "sourceLevel": 1,
        "sourceDescription": "“玄应之气”上限增加40点。“生太极”持续时间降低至2秒，调息时间增加至20秒，但每秒回复70点“玄应之气”且不受推拉效果影响。[人剑合一]状态下每秒额外消耗6点“玄应之气”，期间自身免疫控制（击退和被拉除外）。“三环套月”替换为[天地无极]。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 13386,
        "adaptation": "保留短时生太极免推拉与三环替换后的强攻击；天地无极合入三环，玄应之气不另建资源。"
      },
      {
        "id": "taixu_38540",
        "name": "浑沦",
        "description": "人剑眩晕延长1刻；施放后自身获得25%减伤，持续2刻。",
        "skillMods": {
          "taixu_renjian": {
            "stun": 1
          }
        },
        "effect": {
          "guardAfter": {
            "skill": "taixu_renjian",
            "target": "self",
            "power": 25,
            "duration": 2
          }
        },
        "sourceId": "38540",
        "sourceTalent": "浑沦",
        "sourceName": "浑沦",
        "sourceRole": "太虚剑意",
        "sourceLevel": 1,
        "sourceDescription": "“人剑合一”时定身时间提高1秒，会引爆16尺范围内自身气场，气场被引爆时对中心7尺内敌对目标造成伤害与定身效果，同时为自身添加3秒“生太极”气劲。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 14082,
        "adaptation": "保留人剑控制延长与爆阵后获得生太极保护；仍只引爆覆盖自己的气场。"
      },
      {
        "id": "taixu_14833",
        "name": "玄门",
        "description": "生太极改为圈内增伤12，持续增加4刻，但不再提供减伤和免控。",
        "skillMods": {
          "taixu_shengtaiji": {
            "duration": 4
          }
        },
        "skillSet": {
          "taixu_shengtaiji": {
            "immune": false,
            "reduction": 0,
            "damageBonus": 12
          }
        },
        "sourceId": "14833",
        "sourceTalent": "玄门",
        "sourceName": "玄门",
        "sourceRole": "太虚剑意",
        "sourceLevel": 1,
        "sourceDescription": "“生太极”持续时间提高5秒，“玄应之气”上限提高20点，非战斗状态下每秒额外获得6点“玄应之气”。不再触发“生太极”增益及减速效果，每秒获得5格气，且可激活招式“人剑合一·解”。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 7492,
        "adaptation": "保留生太极失去保护、持续延长、转向输出资源的取舍；持续回气压缩为本作共享气场增伤。"
      }
    ],
    "pool": [
      {
        "id": "taixu_6744",
        "name": "云游",
        "description": "三环套月伤害提高8。",
        "skillMods": {
          "taixu_sanhuan": {
            "power": 8
          }
        },
        "sourceId": "6744",
        "sourceTalent": "云游",
        "sourceName": "云游",
        "sourceRole": "太虚剑意",
        "sourceLevel": 5,
        "sourceDescription": "“云中剑”持续期间，移动速度增加30%，“三环套月”伤害提高50%，“紫气东来”期间“云中剑”命中敌人时为其添加一层“叠刃”并额外回一格气。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 24949,
        "adaptation": "将云中剑期间的三环增伤合为固定收益，不另召唤云中剑。"
      },
      {
        "id": "taixu_20782",
        "name": "剑势",
        "description": "吞日月后6刻内，下一次无我伤害提高12。",
        "effect": {
          "combo": {
            "trigger": "taixu_tunriyue",
            "skill": "taixu_wuwo",
            "power": 12,
            "duration": 6
          }
        },
        "sourceId": "20782",
        "sourceTalent": "剑势",
        "sourceName": "剑势",
        "sourceRole": "太虚剑意",
        "sourceLevel": 5,
        "sourceDescription": "[人剑合一]状态下施展“吞日月”将会额外消耗20点“玄应之气”，“吞日月”会在产生的时候标记其中3个敌方侠士目标8秒，施展“无我无剑”“万剑归宗”命中被标记的目标则使其受到“剑灵”攻击4秒并每秒回复自身2格气，被标记的目标离开“吞日月”1秒后将再次回到“吞日月”中心位置并移除标记。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 1447,
        "adaptation": "保留吞月准备接无我追加打击；标记与剑灵合为一次强化，不保留回拉。"
      },
      {
        "id": "taixu_43862",
        "name": "数穷",
        "description": "无我命中眩晕或封招中的目标，额外造成12伤害。",
        "effect": {
          "conditionalPower": {
            "skill": "taixu_wuwo",
            "controlled": true,
            "power": 12
          }
        },
        "sourceId": "43862",
        "sourceTalent": "数穷",
        "sourceName": "数穷",
        "sourceRole": "太虚剑意",
        "sourceLevel": 7,
        "sourceDescription": "对被定身、锁足、眩晕的目标伤害提高30%。每次命中被定身、锁足、眩晕的目标会使自身会心几率提高2%，持续3秒，最多提高20%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 23457,
        "adaptation": "保留对受控目标增伤，集中到无我；概率会心改为固定伤害。"
      },
      {
        "id": "taixu_17747",
        "name": "吐故纳新",
        "description": "生太极的减伤提高10个百分点。",
        "skillMods": {
          "taixu_shengtaiji": {
            "reduction": 10
          }
        },
        "sourceId": "17747",
        "sourceTalent": "吐故纳新",
        "sourceName": "吐故纳新",
        "sourceRole": "太虚剑意",
        "sourceLevel": 7,
        "sourceDescription": "处于自身“生太极”气场当中，自身受到的伤害降低20%，受到攻击有15%几率令攻击者锁足3秒，该效果每20秒只能触发一次。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 611,
        "adaptation": "保留气场保护增强；沿用本作友方共享规则，不加入随机锁足。"
      },
      {
        "id": "taixu_17743",
        "name": "纵剑",
        "description": "蹑云逐月冷却缩短2刻。",
        "skillMods": {
          "shared_nieyun": {
            "cooldown": -2
          }
        },
        "sourceId": "17743",
        "sourceTalent": "纵剑",
        "sourceName": "纵剑",
        "sourceRole": "太虚剑意",
        "sourceLevel": 7,
        "sourceDescription": "“凭虚御风”调息时间降低至30秒，非受控状态下施展降低5秒调息时间。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4552,
        "adaptation": "将凭虚御风调息缩短合入现有通用轻功。"
      },
      {
        "id": "taixu_32407",
        "name": "和光",
        "description": "无我无剑冷却缩短1刻。",
        "skillMods": {
          "taixu_wuwo": {
            "cooldown": -1
          }
        },
        "sourceId": "32407",
        "sourceTalent": "和光",
        "sourceName": "和光",
        "sourceRole": "太虚剑意",
        "sourceLevel": 7,
        "sourceDescription": "“八荒归元”调息时间降低3秒，变为两层充能。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 3425,
        "adaptation": "将八荒归元的双充能与短调息合入现有单体爆发无我。"
      },
      {
        "id": "taixu_24969",
        "name": "一彻",
        "description": "无我无剑伤害提高8。",
        "skillMods": {
          "taixu_wuwo": {
            "power": 8
          }
        },
        "sourceId": "24969",
        "sourceTalent": "一彻",
        "sourceName": "一彻",
        "sourceRole": "太虚剑意",
        "sourceLevel": 7,
        "sourceDescription": "[人剑合一]状态下施展“无我无剑”将额外造成8-9点(+[1.6250*最终外功攻击])外功伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 28307,
        "adaptation": "保留无我追加伤害，人剑姿态条件合入本作常态剑招。"
      },
      {
        "id": "taixu_46596",
        "name": "御极",
        "description": "三环施放后，自身获得10护盾，持续2刻。",
        "effect": {
          "shield": {
            "skill": "taixu_sanhuan",
            "target": "self",
            "power": 10,
            "duration": 2
          }
        },
        "sourceId": "46596",
        "sourceTalent": "御极",
        "sourceName": "御极",
        "sourceRole": "太虚剑意",
        "sourceLevel": 5,
        "sourceDescription": "“天地无极”可以冲向20尺内目标，该招式调整为2层充能，调息时间增加4秒，伤害提高65%，命中敌人后使自身获得最大气血值12%的伤害吸收盾，持续时间8秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 14079,
        "adaptation": "将天地无极命中后的吸收盾合入三环，与无尤的三环替换关系一致；不增加冲锋或充能。"
      },
      {
        "id": "taixu_18799",
        "name": "故长",
        "description": "生太极持续时间增加4刻。",
        "skillMods": {
          "taixu_shengtaiji": {
            "duration": 4
          }
        },
        "sourceId": "18799",
        "sourceTalent": "故长",
        "sourceName": "故长",
        "sourceRole": "太虚剑意",
        "sourceLevel": 5,
        "sourceDescription": "“碎星辰”变为无调息时间，持续时间增加12秒，只对自己生效，处于“碎星辰”期间自身无视目标60%外功防御。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 12722,
        "adaptation": "将碎星辰延长气场的收益合入现有生太极；不保留自身穿透与无调息。"
      }
    ],
    "defaults": {
      "core": "taixu_38539",
      "pool": [
        "taixu_6744",
        "taixu_20782",
        "taixu_17743"
      ]
    }
  },
  "aoxue": {
    "core": [
      {
        "id": "aoxue_24896",
        "name": "龙驭",
        "description": "上马后8刻内，下一次龙牙伤害提高18。",
        "effect": {
          "combo": {
            "trigger": "aoxue_renchicheng",
            "skill": "aoxue_longya",
            "power": 18,
            "duration": 8
          }
        },
        "sourceId": "24896",
        "sourceTalent": "龙驭",
        "sourceName": "龙驭",
        "sourceRole": "傲血战意",
        "sourceLevel": 1,
        "sourceDescription": "“任驰骋”调息时间降低6秒，不再获得[纵轻骑]效果，施展时获得6层“龙驭”效果，非“骑御”期间每次施展“龙牙”获得一层“龙驭”效果最多25层，“骑御”期间每次施展“龙牙”会消耗一层“龙驭”使本次“龙牙”对非侠士目标造成的伤害提高45%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 13434,
        "adaptation": "保留骑乘准备强化龙牙；龙驭层数合为一次强化，取消侠士与非侠士差别。"
      },
      {
        "id": "aoxue_30654",
        "name": "车悬阵",
        "description": "龙牙主目标伤害降低8，额外对其相邻敌人各造成18伤害。",
        "skillMods": {
          "aoxue_longya": {
            "power": -8
          }
        },
        "effect": {
          "splash": {
            "skill": "aoxue_longya",
            "radius": 1,
            "power": 18
          }
        },
        "sourceId": "30654",
        "sourceTalent": "车悬阵",
        "sourceName": "车悬阵",
        "sourceRole": "傲血战意",
        "sourceLevel": 1,
        "sourceDescription": "该招式“骑御”状态会替换“龙牙”招式，不受“龙牙”秘籍影响，消耗3点战意。施展后自身向右侧划出枪刃，对右侧6尺范围内最多5个敌方目标持续造成100%武器伤害外加7-8点(+[4.0062*最终外功攻击])外功伤害，持续4秒，期间可以施展冲刺招式。再次释放或者结束时会对前方8尺范围造成100%武器伤害外加8-11点(+[4.6562*最终外功攻击])外功伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 17186,
        "adaptation": "保留龙牙位替换为范围挥枪；多段与骑御限制简化，不新增按钮。"
      },
      {
        "id": "aoxue_15158",
        "name": "破重围",
        "description": "断魂刺伤害提高16、距离增加1格，但冷却延长2刻。",
        "skillMods": {
          "aoxue_duanhun": {
            "power": 16,
            "range": 1,
            "cooldown": 2
          }
        },
        "sourceId": "15158",
        "sourceTalent": "破重围",
        "sourceName": "破重围",
        "sourceRole": "傲血战意",
        "sourceLevel": 1,
        "sourceDescription": "纵马疾驰，自身免疫控制、沉默、缴械，自身招式施展距离提高2尺，控制目标并连续造成13次共计[2+3+3+4+4+4+4+4+4+4+4+5+5]-[3+4+4+5+5+5+5+5+5+5+5+6+6]点(+[(0.4250+0.5000+0.5687+0.6375+0.7125+0.7812+0.8562+0.9250+1.0000+1.0687+1.1375+1.2125+1.2812)*最终外功攻击])外功伤害效果并使目标无法施展轻功，命中击倒中的目标伤害提高50%，骑马时方可施展此招式。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 7506,
        "adaptation": "将骑乘强攻的长距离、多段爆发合入断魂；不加入十三段控制与免控。"
      }
    ],
    "pool": [
      {
        "id": "aoxue_6514",
        "name": "长征",
        "description": "断魂刺冷却缩短2刻。",
        "skillMods": {
          "aoxue_duanhun": {
            "cooldown": -2
          }
        },
        "sourceId": "6514",
        "sourceTalent": "长征",
        "sourceName": "长征",
        "sourceRole": "傲血战意",
        "sourceLevel": 2,
        "sourceDescription": "“突”变为2层充能，调息时间提高1秒，命中目标时回复自身1点“战意”。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 638,
        "adaptation": "将突的双充能合入现有冲锋断魂的更短冷却。"
      },
      {
        "id": "aoxue_28442",
        "name": "铁骑",
        "description": "骑乘持续增加2刻，上马时获得12护盾，持续4刻。",
        "skillMods": {
          "aoxue_renchicheng": {
            "duration": 2
          }
        },
        "effect": {
          "shield": {
            "skill": "aoxue_renchicheng",
            "target": "self",
            "power": 12,
            "duration": 4
          }
        },
        "sourceId": "28442",
        "sourceTalent": "铁骑",
        "sourceName": "铁骑",
        "sourceRole": "傲血战意",
        "sourceLevel": 2,
        "sourceDescription": "“任驰骋”不再充能调息时间降低5秒，[纵轻骑]效果持续时间增加5秒，期间成功击倒目标降低“破坚阵”5秒调息。施展时若周围50尺内人数不少于6人，则获得50%护盾，持续15秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 14129,
        "adaptation": "保留上马保护与骑乘增益延长；护盾不再检查原作周围人数。"
      },
      {
        "id": "aoxue_44373",
        "name": "镇远",
        "description": "穿云和龙牙的施放距离各增加1格。",
        "skillMods": {
          "aoxue_chuanyun": {
            "range": 1
          },
          "aoxue_longya": {
            "range": 1
          }
        },
        "sourceId": "44373",
        "sourceTalent": "镇远",
        "sourceName": "镇远",
        "sourceRole": "傲血战意",
        "sourceLevel": 3,
        "sourceDescription": "“羽林枪法”施展距离提高2尺，“破罡”“破军”伤害提高60%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 1457,
        "adaptation": "保留羽林枪法距离提升，集中到两招近战枪术。"
      },
      {
        "id": "aoxue_14824",
        "name": "驰骋",
        "description": "穿云伤害提高6。",
        "skillMods": {
          "aoxue_chuanyun": {
            "power": 6
          }
        },
        "sourceId": "14824",
        "sourceTalent": "驰骋",
        "sourceName": "驰骋",
        "sourceRole": "傲血战意",
        "sourceLevel": 5,
        "sourceDescription": "施展“任驰骋”获得的外功基础攻击力效果提高至30%，可以在“骑御”状态施展“灭”。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 640,
        "adaptation": "将任驰骋攻击增益压缩为常用枪术固定收益，不增加骑御技能。"
      },
      {
        "id": "aoxue_24899",
        "name": "破国",
        "description": "骑乘时每次普通移动的上限增加1格。",
        "skillMods": {
          "aoxue_renchicheng": {
            "moveRange": 1
          }
        },
        "sourceId": "24899",
        "sourceTalent": "破国",
        "sourceName": "破国",
        "sourceRole": "傲血战意",
        "sourceLevel": 6,
        "sourceDescription": "“任驰骋”上马后移动速度提高50%且无需运功，[纵轻骑]效果持续时间提高1秒，期间自身加速值突破上限，提高50%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 13433,
        "adaptation": "保留上马后的移动速度提升，映射为移动格数。"
      },
      {
        "id": "aoxue_18487",
        "name": "守孤城",
        "description": "御持续增加2刻，施放时额外恢复自己6生命。",
        "skillMods": {
          "aoxue_yu": {
            "duration": 2
          }
        },
        "effect": {
          "healAfter": {
            "skill": "aoxue_yu",
            "target": "self",
            "power": 6
          }
        },
        "sourceId": "18487",
        "sourceTalent": "守孤城",
        "sourceName": "守孤城",
        "sourceRole": "傲血战意",
        "sourceLevel": 7,
        "sourceDescription": "“御”抵御伤害的持续时间延长4秒，施展后每秒回复3%的气血，持续5秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4549,
        "adaptation": "保留御持续延长与自疗；逐秒恢复压缩为施放时的一次治疗。"
      },
      {
        "id": "aoxue_15001",
        "name": "龙血",
        "description": "龙牙距离增加1格，消耗断魂标记时额外伤害再提高8。",
        "skillMods": {
          "aoxue_longya": {
            "range": 1,
            "bonus": 8
          }
        },
        "sourceId": "15001",
        "sourceTalent": "龙血",
        "sourceName": "龙血",
        "sourceRole": "傲血战意",
        "sourceLevel": 7,
        "sourceDescription": "“龙牙”施展距离提高2尺，“龙牙”命中有自身“流血”效果的目标额外造成30%伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 7495,
        "adaptation": "保留龙牙增距与命中自身流血目标的增伤关系；流血条件用本作断魂标记承接。"
      },
      {
        "id": "aoxue_5666",
        "name": "风虎",
        "description": "穿云和龙牙伤害各提高4。",
        "skillMods": {
          "aoxue_chuanyun": {
            "power": 4
          },
          "aoxue_longya": {
            "power": 4
          }
        },
        "sourceId": "5666",
        "sourceTalent": "风虎",
        "sourceName": "风虎",
        "sourceRole": "傲血战意",
        "sourceLevel": 7,
        "sourceDescription": "每点“战意”增加“穿云”“龙吟”“龙牙”“灭”5%伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2993,
        "adaptation": "战意点数的伤害提升压缩为两招固定收益，不另设资源。"
      },
      {
        "id": "aoxue_5673",
        "name": "飞将",
        "description": "龙牙命中眩晕或封招中的目标，额外造成12伤害。",
        "effect": {
          "conditionalPower": {
            "skill": "aoxue_longya",
            "controlled": true,
            "power": 12
          }
        },
        "sourceId": "5673",
        "sourceTalent": "飞将",
        "sourceName": "飞将",
        "sourceRole": "傲血战意",
        "sourceLevel": 3,
        "sourceDescription": "对击倒状态的目标伤害提高50%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 639,
        "adaptation": "将击倒目标增伤映射为本作受控目标，集中到龙牙。"
      }
    ],
    "defaults": {
      "core": "aoxue_24896",
      "pool": [
        "aoxue_6514",
        "aoxue_24899",
        "aoxue_15001"
      ]
    }
  },
  "huajian": {
    "core": [
      {
        "id": "huajian_30596",
        "name": "飞白",
        "description": "玉石保留两毒，毒伤提高50%，剩余补足5跳；重复增伤不叠加。",
        "skillSet": {
          "huajian_yushi": {
            "detonateRatio": 0
          }
        },
        "effect": {
          "keepDots": true,
          "amplifyDots": {
            "skill": "huajian_yushi",
            "ratio": 1.5,
            "refreshTicks": 5
          }
        },
        "sourceId": "30596",
        "sourceTalent": "飞白",
        "sourceName": "飞白",
        "sourceRole": "花间游",
        "sourceLevel": 1,
        "sourceDescription": "“玉石俱焚”不再吞噬持续伤害，而是使其剩余伤害提升105%。目标12秒内被自身附带持续伤害的招式命中时，其附带的持续伤害也会提高105%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 17211,
        "adaptation": "保留玉石不吞噬、强化剩余持续伤害的核心变化；按本作8刻冷却将现有两毒补至至少5跳，保持下一跳时点，重复强化不叠乘。不附加原文后续12秒新毒强化。"
      },
      {
        "id": "huajian_5774",
        "name": "风烟翠",
        "description": "商阳同时给目标相邻的其他敌人挂毒，邻近目标不受商阳的即时伤害。",
        "effect": {
          "dotSplash": {
            "skill": "huajian_shangyang",
            "radius": 1
          }
        },
        "sourceId": "5774",
        "sourceTalent": "风烟翠",
        "sourceName": "风烟翠",
        "sourceRole": "花间游",
        "sourceLevel": 3,
        "sourceDescription": "“商阳指”“钟林毓秀”命中时可将该效果添加给目标半径8尺内的最多5个目标。“玉石俱焚”可以作用于目标15尺内额外1个目标，命中侠士时根据每个目标被吞噬的持续伤害数量对其造成15-17点(+[2.0833*最终混元内功攻击])额外伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 3016,
        "adaptation": "保留商阳向周围目标传播；玉石额外目标分支暂不加入。"
      },
      {
        "id": "huajian_26692",
        "name": "钟灵",
        "description": "玉石后6刻内，下一次兰摧的直接伤害提高12。",
        "effect": {
          "combo": {
            "trigger": "huajian_yushi",
            "skill": "huajian_lancui",
            "power": 12,
            "duration": 6
          }
        },
        "sourceId": "26692",
        "sourceTalent": "钟灵",
        "sourceName": "钟灵",
        "sourceRole": "花间游",
        "sourceLevel": 6,
        "sourceDescription": "施展“玉石俱焚”触发吞噬时下一“兰摧玉折”或“钟林毓秀”无需运功且消耗20墨意，自身18秒内基础攻击提高15%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4555,
        "adaptation": "保留玉石后强化重新上毒的衔接；现有兰摧已无需读条，攻击增益压缩为下一次兰摧直伤。"
      }
    ],
    "pool": [
      {
        "id": "huajian_5762",
        "name": "青歌",
        "description": "阳明指伤害提高6。",
        "skillMods": {
          "huajian_yangming": {
            "power": 6
          }
        },
        "sourceId": "5762",
        "sourceTalent": "青歌",
        "sourceName": "青歌",
        "sourceRole": "花间游",
        "sourceLevel": 7,
        "sourceDescription": "“商阳指”命中非侠士目标后，18秒内自身基础攻击力提高15%，“阳明指”额外恢复5点墨意。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 11828,
        "adaptation": "将商阳命中后的攻击提升集中到阳明；不区分侠士与非侠士，不另建墨意。"
      },
      {
        "id": "huajian_23945",
        "name": "生风",
        "description": "兰摧玉折冷却缩短2刻。",
        "skillMods": {
          "huajian_lancui": {
            "cooldown": -2
          }
        },
        "sourceId": "23945",
        "sourceTalent": "生风",
        "sourceName": "生风",
        "sourceRole": "花间游",
        "sourceLevel": 5,
        "sourceDescription": "“钟林毓秀”“兰摧玉折”会心提高10%，可以在移动中施展，运功时间降低0.5秒，命中后减少0.5秒基础调息时间。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 11824,
        "adaptation": "将移动施法、运功和公共调息缩短压缩为上毒技能更短冷却。"
      },
      {
        "id": "huajian_6682",
        "name": "流离",
        "description": "玉石俱焚冷却缩短2刻。",
        "skillMods": {
          "huajian_yushi": {
            "cooldown": -2
          }
        },
        "sourceId": "6682",
        "sourceTalent": "流离",
        "sourceName": "流离",
        "sourceRole": "花间游",
        "sourceLevel": 4,
        "sourceDescription": "每次消耗墨意，获得[流离]。“玉石俱焚”每吞噬一个持续伤害效果，调息时间降低1.25秒，最多降低3.75秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 3002,
        "adaptation": "将按吞毒数量减少调息简化为固定短冷却；对飞白分支也有效。"
      },
      {
        "id": "huajian_6686",
        "name": "兰舟",
        "description": "商阳和兰摧每次持续伤害各提高2。",
        "skillMods": {
          "huajian_shangyang": {
            "dotPower": 2
          },
          "huajian_lancui": {
            "dotPower": 2
          }
        },
        "sourceId": "6686",
        "sourceTalent": "兰舟",
        "sourceName": "兰舟",
        "sourceRole": "花间游",
        "sourceLevel": 4,
        "sourceDescription": "混元性持续伤害提高15%，持续伤害效果被卸除后，每个持续伤害使目标1.5秒内无法受到治疗效果，最多叠加4.5秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 3016,
        "adaptation": "保留持续伤害增强；不加入被驱散后的禁疗反制。"
      },
      {
        "id": "huajian_18268",
        "name": "轻鸿",
        "description": "太阴冷却缩短2刻，施放后获得40%减伤，持续2刻。",
        "skillMods": {
          "huajian_taiyin": {
            "cooldown": -2
          }
        },
        "effect": {
          "guardAfter": {
            "skill": "huajian_taiyin",
            "target": "self",
            "power": 40,
            "duration": 2
          }
        },
        "sourceId": "18268",
        "sourceTalent": "轻鸿",
        "sourceName": "轻鸿",
        "sourceRole": "花间游",
        "sourceLevel": 7,
        "sourceDescription": "“太阴指”变为2层充能技能，充能时间17秒，但无法被“春泥护花”重置调息时间。减伤效果提高至40%，持续时间提高至8秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 1515,
        "adaptation": "保留太阴更多使用机会与减伤；两层充能压缩为短冷却。"
      },
      {
        "id": "huajian_42167",
        "name": "春寒",
        "description": "玉石俱焚冷却缩短1刻。",
        "skillMods": {
          "huajian_yushi": {
            "cooldown": -1
          }
        },
        "sourceId": "42167",
        "sourceTalent": "春寒",
        "sourceName": "春寒",
        "sourceRole": "花间游",
        "sourceLevel": 7,
        "sourceDescription": "“乱洒青荷”调息时间降低20秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 405,
        "adaptation": "将乱洒青荷的爆发准备调息缩短合入现有爆发格玉石。"
      },
      {
        "id": "huajian_24919",
        "name": "洛川神韵",
        "description": "阳明额外对目标相邻的其他敌人各造成10伤害。",
        "effect": {
          "splash": {
            "skill": "huajian_yangming",
            "radius": 1,
            "power": 10
          }
        },
        "sourceId": "24919",
        "sourceTalent": "洛川神韵",
        "sourceName": "洛川神韵",
        "sourceRole": "花间游",
        "sourceLevel": 6,
        "sourceDescription": "挥洒墨笔，对目标侠士造成12-13点(+[1.2604*最终混元内功攻击])混元内功伤害，并溅射其周围10尺内的一位敌方侠士造成12-13点(+[1.2604*最终混元内功攻击])混元内功伤害，使其被墨迹相连，持续10秒。墨迹相连期间，两者也会同样受到对方受到的伤害的40%。若两者相距超过12尺则墨迹炸裂，造成12-13点(+[4.8125*最终混元内功攻击])混元内功伤害并且无法施展招式，持续4秒。若施展时未成功连接，则返还20秒调息时间。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 14146,
        "adaptation": "将新主动的邻近溅射合入阳明；不保留持续伤害链接与拉断封招。"
      },
      {
        "id": "huajian_42168",
        "name": "晴昼",
        "description": "太阴施放后，自身获得12护盾，持续3刻。",
        "effect": {
          "shield": {
            "skill": "huajian_taiyin",
            "target": "self",
            "power": 12,
            "duration": 3
          }
        },
        "sourceId": "42168",
        "sourceTalent": "晴昼",
        "sourceName": "晴昼",
        "sourceRole": "花间游",
        "sourceLevel": 2,
        "sourceDescription": "“乱洒青荷”变为2层充能技能，施展后获得最大气血值15%的伤害吸收盾，持续6秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 16222,
        "adaptation": "将乱洒青荷的护盾合入现有准备与自保招式太阴；不增加新按钮。"
      },
      {
        "id": "huajian_44339",
        "name": "青冠",
        "description": "玉石俱焚的直接伤害提高10。",
        "skillMods": {
          "huajian_yushi": {
            "power": 10
          }
        },
        "sourceId": "44339",
        "sourceTalent": "青冠",
        "sourceName": "青冠",
        "sourceRole": "花间游",
        "sourceLevel": 2,
        "sourceDescription": "无双等级提高20%，招式无视敌方65%内功防御等级。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4492,
        "adaptation": "将内功穿透与无双提升压缩为爆发格直接伤害，不影响引爆比例。"
      }
    ],
    "defaults": {
      "core": "huajian_30596",
      "pool": [
        "huajian_5762",
        "huajian_23945",
        "huajian_6686"
      ]
    }
  },
  "lijing": {
    "core": [
      {
        "id": "lijing_5779",
        "name": "南柯",
        "description": "春泥的减伤提高15个百分点，持续时间增加1刻。",
        "skillMods": {
          "lijing_chunni": {
            "power": 15,
            "duration": 1
          }
        },
        "sourceId": "5779",
        "sourceTalent": "南柯",
        "sourceName": "南柯",
        "sourceRole": "离经易道",
        "sourceLevel": 1,
        "sourceDescription": "“春泥护花”的伤害减免效果提高15%，层数增加4层。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 3014,
        "adaptation": "保留春泥减伤和可承受次数增强；次数合并为更长持续。"
      },
      {
        "id": "lijing_42300",
        "name": "自济",
        "description": "局针施放后，额外恢复自己6生命。",
        "effect": {
          "healAfter": {
            "skill": "lijing_juzhen",
            "target": "self",
            "power": 6
          }
        },
        "sourceId": "42300",
        "sourceTalent": "自济",
        "sourceName": "自济",
        "sourceRole": "离经易道",
        "sourceLevel": 1,
        "sourceDescription": "成功施展“太素九针”套路招式时会使自身获得1层[毫针]，[毫针]非贯体回复效果提高30%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 1521,
        "adaptation": "将治疗招式获得毫针的受击回疗压缩为施放局针时自疗，保留照顾队友时维持续航。"
      },
      {
        "id": "lijing_38609",
        "name": "微潮",
        "description": "对眩晕或封招中的目标施放握针时，额外立即治疗16。",
        "effect": {
          "conditionalPower": {
            "skill": "lijing_wozhen",
            "controlled": true,
            "power": 16
          }
        },
        "sourceId": "38609",
        "sourceTalent": "微潮",
        "sourceName": "微潮",
        "sourceRole": "离经易道",
        "sourceLevel": 1,
        "sourceDescription": "“握针”效果每跳造成治疗时，若目标被锁足、定身、眩晕、击倒、被击僵直，则造成一次56-112点(+[0.9531*最终治疗成效])治疗量。“握针”造成完整治疗时，恢复自身5点墨意。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 396,
        "adaptation": "保留握针对受控队友的额外疗效；逐跳触发压缩为施放时救急，不增加每跳判定。"
      }
    ],
    "pool": [
      {
        "id": "lijing_5781",
        "name": "述怀",
        "description": "握针的持续治疗增加2次。",
        "skillMods": {
          "lijing_wozhen": {
            "hotTicks": 2
          }
        },
        "sourceId": "5781",
        "sourceTalent": "述怀",
        "sourceName": "述怀",
        "sourceRole": "离经易道",
        "sourceLevel": 2,
        "sourceDescription": "“握针”持续时间增加6秒，受到伤害有80%几率使下一跳“握针”效果立刻生效。“彼针”命中目标后，使目标获得“握针”。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 3000,
        "adaptation": "保留握针延长；不使用受击概率提前跳。"
      },
      {
        "id": "lijing_30647",
        "name": "锋末",
        "description": "局针治疗带有自己握针的目标时，额外治疗12。",
        "effect": {
          "hotBurst": {
            "skill": "lijing_juzhen",
            "power": 12
          }
        },
        "sourceId": "30647",
        "sourceTalent": "锋末",
        "sourceName": "锋末",
        "sourceRole": "离经易道",
        "sourceLevel": 2,
        "sourceDescription": "“提针”运功时间降低0.25秒，可以在移动中施展，运功不会被打退，当命中带有自身“握针”或“毫针”效果的非自身目标时，会额外使目标和自身同时恢复20-22点(+[1.1197*最终治疗成效])气血值。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 17188,
        "adaptation": "将提针合入直疗局针，保留对自身持续治疗目标的额外疗效，不额外治疗施法者。"
      },
      {
        "id": "lijing_23944",
        "name": "沁莲",
        "description": "春泥冷却缩短2刻，同时给自己60%减伤，持续4刻。",
        "skillMods": {
          "lijing_chunni": {
            "cooldown": -2
          }
        },
        "effect": {
          "guardAfter": {
            "skill": "lijing_chunni",
            "target": "self",
            "power": 60,
            "duration": 4
          }
        },
        "sourceId": "23944",
        "sourceTalent": "沁莲",
        "sourceName": "沁莲",
        "sourceRole": "离经易道",
        "sourceLevel": 4,
        "sourceDescription": "“春泥护花”调息时间降低8秒，给友方目标施展“春泥护花”自身也将获得“春泥护花”效果，但自身获得的“春泥护花”效果不受秘籍、奇穴加成。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 13436,
        "adaptation": "保留春泥同时保护自身与调息缩短；自身保护取基础60%和4刻，不受南柯等加成。"
      },
      {
        "id": "lijing_5791",
        "name": "踏冰",
        "description": "局针先清除目标的普通负面状态，再治疗。",
        "skillSet": {
          "lijing_juzhen": {
            "effect": "cleanse"
          }
        },
        "sourceId": "5791",
        "sourceTalent": "踏冰",
        "sourceName": "踏冰",
        "sourceRole": "离经易道",
        "sourceLevel": 4,
        "sourceDescription": "“提针”能够为友方目标卸除阳性不利效果、阴性不利效果、混元不利效果、毒性不利效果、点穴不利效果各一个。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 395,
        "adaptation": "将提针净化合入直疗局针；不驱散首领内力震荡等特殊状态。"
      },
      {
        "id": "lijing_5782",
        "name": "青律",
        "description": "局针治疗提高6，并给目标20%减伤，持续1刻。",
        "skillMods": {
          "lijing_juzhen": {
            "power": 6
          }
        },
        "effect": {
          "guardAfter": {
            "skill": "lijing_juzhen",
            "target": "target",
            "power": 20,
            "duration": 1
          }
        },
        "sourceId": "5782",
        "sourceTalent": "青律",
        "sourceName": "青律",
        "sourceRole": "离经易道",
        "sourceLevel": 5,
        "sourceDescription": "“长针”的运功时间减少0.375秒且治疗成效提高20%。战斗中施展时使目标附带1层春泥护花效果，对于同一目标每2秒触发一次该效果。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 3006,
        "adaptation": "将长针合入直疗局针，保留疗效增强与附带短春泥。"
      },
      {
        "id": "lijing_37236",
        "name": "惊寐",
        "description": "施放春泥时，额外恢复目标8生命。",
        "effect": {
          "healAfter": {
            "skill": "lijing_chunni",
            "target": "target",
            "power": 8
          }
        },
        "sourceId": "37236",
        "sourceTalent": "惊寐",
        "sourceName": "惊寐",
        "sourceRole": "离经易道",
        "sourceLevel": 7,
        "sourceDescription": "“春泥护花”不受被击消耗和卸除影响，期间每秒回复气血值，持续15秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 21979,
        "adaptation": "保留春泥附加回血，持续回血压缩为一次治疗；不加入不可驱散。"
      },
      {
        "id": "lijing_42571",
        "name": "同命",
        "description": "听风吹雪冷却缩短2刻。",
        "skillMods": {
          "lijing_tingfeng": {
            "cooldown": -2
          }
        },
        "sourceId": "42571",
        "sourceTalent": "同命",
        "sourceName": "同命",
        "sourceRole": "离经易道",
        "sourceLevel": 7,
        "sourceDescription": "“听风吹雪”调息时间降低15秒，施展后将自身和团队目标连接10秒，双方被疗成效提高20%，10秒内可激活二段招式“听风吹雪·同命”，对自己施展可以让连接对象为自己承担伤害，对连接对象施展可以使自身为连接对象承担伤害，承伤效果持续5秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 25000,
        "adaptation": "保留听风调息缩短，不新增二段互相承伤链接。"
      },
      {
        "id": "lijing_19262",
        "name": "清露",
        "description": "利针不再有冷却。",
        "skillSet": {
          "lijing_lizhen": {
            "cooldown": 0
          }
        },
        "sourceId": "19262",
        "sourceTalent": "清露",
        "sourceName": "清露",
        "sourceRole": "离经易道",
        "sourceLevel": 7,
        "sourceDescription": "“利针”无调息时间，额外卸除敌方目标阴性、混元性、阳性、毒性气劲各一个，友方目标阴性、混元性、阳性、毒性、点穴不利效果各一个。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 9522,
        "adaptation": "保留利针无调息；仍使用本作既有友方净化范围，不添加敌方驱散。"
      },
      {
        "id": "lijing_44481",
        "name": "知寒",
        "description": "局针同时治疗目标相邻的其他友方，各恢复8生命。",
        "effect": {
          "healSplash": {
            "skill": "lijing_juzhen",
            "radius": 1,
            "power": 8
          }
        },
        "sourceId": "44481",
        "sourceTalent": "知寒",
        "sourceName": "知寒",
        "sourceRole": "离经易道",
        "sourceLevel": 3,
        "sourceDescription": "“布散”效果持续期间施展“长针”会对目标及其小队成员造成一次治疗，若其存在来源于自身的“握针”则使“握针”剩余治疗量提高7%，可叠加3次。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 27139,
        "adaptation": "将长针小队治疗合入局针，去掉布散前置；不叠加握针剩余治疗增幅。"
      }
    ],
    "defaults": {
      "core": "lijing_5779",
      "pool": [
        "lijing_5781",
        "lijing_23944",
        "lijing_42571"
      ]
    }
  },
  "bingxin": {
    "core": [
      {
        "id": "bingxin_37316",
        "name": "芳姿畅音",
        "description": "剑气后6刻内，下一次剑破伤害提高16，原地出招后2刻可再行动。",
        "effect": {
          "combo": {
            "trigger": "bingxin_jianqi",
            "skill": "bingxin_jianpo",
            "power": 16,
            "duration": 6,
            "timeCost": 2
          }
        },
        "sourceId": "37316",
        "sourceTalent": "芳姿畅音",
        "sourceName": "芳姿畅音",
        "sourceRole": "冰心诀",
        "sourceLevel": 1,
        "sourceDescription": "将根据5秒内施展的下一个“猿公剑法”套路下招式产生不同的“留芳仙姿”，每携带一种“留芳仙姿”使自身最终伤害提高5%，“留芳仙姿”在战斗状态下持续25秒，持续时间内，自身施展对应“猿公剑法”后获得1点剑舞，命中目标造成伤害追加额外阴性内功伤害，触发该次阴性内功伤害视作施展“猿公剑法”套路下招式。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 21962,
        "adaptation": "将交替使用不同猿公剑招积累留芳的收益，压缩为剑气接剑破的确定连招。"
      },
      {
        "id": "bingxin_5854",
        "name": "珑韵",
        "description": "剑气主目标伤害降低4，额外对其相邻敌人各造成14伤害。",
        "skillMods": {
          "bingxin_jianqi": {
            "power": -4
          }
        },
        "effect": {
          "splash": {
            "skill": "bingxin_jianqi",
            "radius": 1,
            "power": 14
          }
        },
        "sourceId": "5854",
        "sourceTalent": "珑韵",
        "sourceName": "珑韵",
        "sourceRole": "冰心诀",
        "sourceLevel": 5,
        "sourceDescription": "“玳弦急曲”立即造成2-3点(+[0.1979*最终阴性内功攻击])阴性内功伤害，运功不被打退，能够对目标周围8尺范围内的额外5个目标造成伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4509,
        "adaptation": "将玳弦急曲的范围伤害分支合入普通输出剑气，不新增读条技能。"
      },
      {
        "id": "bingxin_6907",
        "name": "玉骨",
        "description": "鹊踏枝的减伤提高至50%，持续时间增加1刻。",
        "skillMods": {
          "bingxin_quetazhi": {
            "duration": 1
          }
        },
        "skillSet": {
          "bingxin_quetazhi": {
            "power": 50
          }
        },
        "sourceId": "6907",
        "sourceTalent": "玉骨",
        "sourceName": "玉骨",
        "sourceRole": "冰心诀",
        "sourceLevel": 7,
        "sourceDescription": "施展“鹊踏枝”不再获得外功闪避效果，但使自身受到的伤害降低50%，持续6秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 906,
        "adaptation": "保留鹊踏枝以确定减伤代替闪避的方向；本作基础已经不用概率闪避。"
      }
    ],
    "pool": [
      {
        "id": "bingxin_38617",
        "name": "明空",
        "description": "剑破虚空冷却缩短2刻。",
        "skillMods": {
          "bingxin_jianpo": {
            "cooldown": -2
          }
        },
        "sourceId": "38617",
        "sourceTalent": "明空",
        "sourceName": "明空",
        "sourceRole": "冰心诀",
        "sourceLevel": 3,
        "sourceDescription": "“剑破虚空”调息时间降低6秒，不再打断目标运功、不会使目标无法施展内功招式和施展轻功招式，获得的“剑舞长空”效果持续时间变为6秒，不再附带护盾，提高自身5%会心和20%会心效果。施展“剑气长江”后降低“剑破虚空”0.5秒调息时间。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 23471,
        "adaptation": "保留剑破短调息分支；基础剑破本就不附带打断或护盾。"
      },
      {
        "id": "bingxin_44357",
        "name": "霜重",
        "description": "剑破冷却延长2刻，命中后使目标下次行动多等2刻。",
        "skillMods": {
          "bingxin_jianpo": {
            "cooldown": 2
          }
        },
        "skillSet": {
          "bingxin_jianpo": {
            "effect": "seal",
            "duration": 4
          }
        },
        "sourceId": "44357",
        "sourceTalent": "霜重",
        "sourceName": "霜重",
        "sourceRole": "冰心诀",
        "sourceLevel": 3,
        "sourceDescription": "“剑破虚空”调息时间增加10秒，使当前目标无法施展内外功招式，持续3秒，但不再使目标无法施展轻功招式。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 24984,
        "adaptation": "将剑破较长封招压缩为本作封招效果，可被免控抵挡。"
      },
      {
        "id": "bingxin_14727",
        "name": "繁姿",
        "description": "剑气施放后，额外恢复自己4生命。",
        "effect": {
          "healAfter": {
            "skill": "bingxin_jianqi",
            "target": "self",
            "power": 4
          }
        },
        "sourceId": "14727",
        "sourceTalent": "繁姿",
        "sourceName": "繁姿",
        "sourceRole": "冰心诀",
        "sourceLevel": 2,
        "sourceDescription": "阴性招式会心后，自身回复2%气血值。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 7460,
        "adaptation": "将会心触发自疗改为普通输出后的确定小额自疗。"
      },
      {
        "id": "bingxin_5864",
        "name": "枕上",
        "description": "剑气出招后的等待减少1刻，至少仍需1刻。",
        "skillMods": {
          "bingxin_jianqi": {
            "timeCost": -1
          }
        },
        "sourceId": "5864",
        "sourceTalent": "枕上",
        "sourceName": "枕上",
        "sourceRole": "冰心诀",
        "sourceLevel": 2,
        "sourceDescription": "“猿公剑法”套路下招式会心后，自身加速率提高5%，无视目标50%内功防御，持续15秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4527,
        "adaptation": "将会心加速与穿透集中为普通剑招提速，不加入概率触发。"
      },
      {
        "id": "bingxin_5852",
        "name": "新妆",
        "description": "剑气长江伤害提高8。",
        "skillMods": {
          "bingxin_jianqi": {
            "power": 8
          }
        },
        "sourceId": "5852",
        "sourceTalent": "新妆",
        "sourceName": "新妆",
        "sourceRole": "冰心诀",
        "sourceLevel": 5,
        "sourceDescription": "“玳弦急曲”每0.75秒造成一次阴性内功伤害，每跳附带45%额外伤害，完整运功后不再附带“急曲”效果，持续2.25秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4500,
        "adaptation": "将玳弦急曲直接伤害分支合入现有普通输出剑气，不新增急曲。"
      },
      {
        "id": "bingxin_5866",
        "name": "悲秋",
        "description": "帝骖龙翔冷却缩短2刻。",
        "skillMods": {
          "bingxin_dican": {
            "cooldown": -2
          }
        },
        "sourceId": "5866",
        "sourceTalent": "悲秋",
        "sourceName": "悲秋",
        "sourceRole": "冰心诀",
        "sourceLevel": 7,
        "sourceDescription": "“帝骖龙翔”、“雷霆震怒”调息时间降低50%，若命中后未成功控制目标则使目标4秒内无法施展轻功。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4572,
        "adaptation": "保留帝骖更短调息，不添加失败后的封轻功。"
      },
      {
        "id": "bingxin_5882",
        "name": "倾城",
        "description": "剑气施放后，自身获得15%减伤，持续2刻。",
        "effect": {
          "guardAfter": {
            "skill": "bingxin_jianqi",
            "target": "self",
            "power": 15,
            "duration": 2
          }
        },
        "sourceId": "5882",
        "sourceTalent": "倾城",
        "sourceName": "倾城",
        "sourceRole": "冰心诀",
        "sourceLevel": 7,
        "sourceDescription": "“剑舞”状态下自身受到的伤害降低15%，移动速度增加10%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 1497,
        "adaptation": "将剑舞期间减伤改为持续用剑招维持的短保护。"
      },
      {
        "id": "bingxin_6779",
        "name": "朝露",
        "description": "鹊踏枝使蹑云的剩余冷却缩短2刻。",
        "effect": {
          "cooldownRefund": {
            "trigger": "bingxin_quetazhi",
            "skill": "shared_nieyun",
            "amount": 2
          }
        },
        "sourceId": "6779",
        "sourceTalent": "朝露",
        "sourceName": "朝露",
        "sourceRole": "冰心诀",
        "sourceLevel": 7,
        "sourceDescription": "“剑舞”期间提高自身5%阴性基础攻击力，施展“鹊踏枝”返还5秒“剑影留痕”调息时间。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 1492,
        "adaptation": "保留鹊踏枝返还机动招式调息的关系，将剑影留痕对应到本作蹑云；不再额外增加剑气伤害。"
      },
      {
        "id": "bingxin_36013",
        "name": "闻月",
        "description": "鹊踏枝施放时额外恢复自己8生命。",
        "effect": {
          "healAfter": {
            "skill": "bingxin_quetazhi",
            "target": "self",
            "power": 8
          }
        },
        "sourceId": "36013",
        "sourceTalent": "闻月",
        "sourceName": "闻月",
        "sourceRole": "冰心诀",
        "sourceLevel": 7,
        "sourceDescription": "施展“天地低昂”使得自身回复15%气血值，受到伤害降低55%，持续10秒，此效果不会被卸除，持续时长不受秘籍影响。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 20076,
        "adaptation": "将天地低昂的即时自疗合入现有自保格鹊踏枝，不添加不可驱散。"
      }
    ],
    "defaults": {
      "core": "bingxin_37316",
      "pool": [
        "bingxin_38617",
        "bingxin_5864",
        "bingxin_5866"
      ]
    }
  },
  "yunchang": {
    "core": [
      {
        "id": "yunchang_5888",
        "name": "散余霞",
        "description": "回雪同时治疗目标相邻的其他友方，各恢复12生命。",
        "effect": {
          "healSplash": {
            "skill": "yunchang_huixue",
            "radius": 1,
            "power": 12
          }
        },
        "sourceId": "5888",
        "sourceTalent": "散余霞",
        "sourceName": "散余霞",
        "sourceRole": "云裳心经",
        "sourceLevel": 1,
        "sourceDescription": "“回雪飘摇”能够对目标周围8尺内的额外2个目标作用。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4563,
        "adaptation": "保留回雪范围治疗；距离与人数改为棋盘相邻友方。"
      },
      {
        "id": "yunchang_5891",
        "name": "秋深",
        "description": "回雪治疗带有自己翔鸾持续治疗的目标时，额外治疗16。",
        "effect": {
          "hotBurst": {
            "skill": "yunchang_huixue",
            "power": 16
          }
        },
        "sourceId": "5891",
        "sourceTalent": "秋深",
        "sourceName": "秋深",
        "sourceRole": "云裳心经",
        "sourceLevel": 1,
        "sourceDescription": "“回雪飘摇”每跳使“风袖低昂”调息时间降低0.5秒。目标身上每存在一个属于自身的持续疗伤效果，“回雪飘摇”的疗伤效果提高30%，施展“风袖低昂”获得1点剑舞。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 911,
        "adaptation": "保留回雪对自身持续治疗目标的增疗；不额外减少风袖调息。"
      },
      {
        "id": "yunchang_44355",
        "name": "鸾月",
        "description": "翔鸾立即治疗提高4，后续每次治疗提高5。",
        "skillMods": {
          "yunchang_xiangluan": {
            "power": 4,
            "hotPower": 5
          }
        },
        "sourceId": "44355",
        "sourceTalent": "鸾月",
        "sourceName": "鸾月",
        "sourceRole": "云裳心经",
        "sourceLevel": 1,
        "sourceDescription": "“翔鸾舞柳”、“上元点鬟”治疗效果提高45%，持续治疗效果被卸除时回复侠士目标7%最大气血值，2秒内的每2跳“回雪飘摇”使属于自身的“翔舞”、“上元点鬟”持续治疗效果立刻生效一跳。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 24989,
        "adaptation": "保留持续疗伤增强；上元并入翔鸾，不加入驱散回疗与提前跳。"
      }
    ],
    "pool": [
      {
        "id": "yunchang_18475",
        "name": "秋月",
        "description": "王母治疗提高10，并给目标25%减伤，持续2刻。",
        "skillMods": {
          "yunchang_wangmu": {
            "power": 10
          }
        },
        "effect": {
          "guardAfter": {
            "skill": "yunchang_wangmu",
            "target": "target",
            "power": 25,
            "duration": 2
          }
        },
        "sourceId": "18475",
        "sourceTalent": "秋月",
        "sourceName": "秋月",
        "sourceRole": "云裳心经",
        "sourceLevel": 1,
        "sourceDescription": "“王母挥袂”变为2层充能技能，治疗效果提高25%，施展后额外获得1点剑舞并使目标受到伤害降低25%，持续4秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 9546,
        "adaptation": "保留王母增疗与短减伤，不额外实现充能。"
      },
      {
        "id": "yunchang_21269",
        "name": "垂眉",
        "description": "王母、风袖治疗各提高6，翔鸾即时治疗提高3。",
        "skillMods": {
          "yunchang_wangmu": {
            "power": 6
          },
          "yunchang_fengxiu": {
            "power": 6
          },
          "yunchang_xiangluan": {
            "power": 3
          }
        },
        "sourceId": "21269",
        "sourceTalent": "垂眉",
        "sourceName": "垂眉",
        "sourceRole": "云裳心经",
        "sourceLevel": 2,
        "sourceDescription": "疗伤招式会心后，基础疗伤成效提高2%，可以叠加5层，持续10秒。施展“风袖低昂”“王母挥袂”“翔鸾舞柳” “上元点鬟”时，造成额外25%的治疗效果。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 24409,
        "adaptation": "保留指定治疗招式的额外疗效，不加入会心叠层。"
      },
      {
        "id": "yunchang_30558",
        "name": "拂罗",
        "description": "风袖治疗提高8、减伤变为65%，但冷却延长1刻。",
        "skillMods": {
          "yunchang_fengxiu": {
            "power": 8,
            "cooldown": 1
          }
        },
        "skillSet": {
          "yunchang_fengxiu": {
            "reduction": 65
          }
        },
        "sourceId": "30558",
        "sourceTalent": "拂罗",
        "sourceName": "拂罗",
        "sourceRole": "云裳心经",
        "sourceLevel": 2,
        "sourceDescription": "“风袖低昂”调息时间增加2秒，施展立即回复目标10%气血，附带的“风袖低昂”减伤效果提高至65%，并使30尺内的3名小队成员获得60秒[拂罗]效果。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 17171,
        "adaptation": "保留风袖加治疗、强减伤和更长调息，不加入额外拂罗气劲。"
      },
      {
        "id": "yunchang_18221",
        "name": "余寒映日",
        "description": "回雪治疗提高4，施放距离增加1格。",
        "skillMods": {
          "yunchang_huixue": {
            "power": 4,
            "range": 1
          }
        },
        "sourceId": "18221",
        "sourceTalent": "余寒映日",
        "sourceName": "余寒映日",
        "sourceRole": "云裳心经",
        "sourceLevel": 5,
        "sourceDescription": "需要“名动四方”触发的剑舞状态，施展后获得12秒“映日”效果：每秒获得1点剑舞，提高自身20%急速效果和移动速度；“回雪飘摇”治疗量提高10%，施展距离增加5尺，每跳有20%的几率使施展时选择的目标身上“上元点鬟”剩余疗伤效果立即生效。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 7497,
        "adaptation": "保留回雪增疗与增距；主动强化合为常驻，不使用概率引爆。"
      },
      {
        "id": "yunchang_41995",
        "name": "霞绡",
        "description": "王母同时治疗目标相邻的其他友方，各恢复8生命。",
        "effect": {
          "healSplash": {
            "skill": "yunchang_wangmu",
            "radius": 1,
            "power": 8
          }
        },
        "sourceId": "41995",
        "sourceTalent": "霞绡",
        "sourceName": "霞绡",
        "sourceRole": "云裳心经",
        "sourceLevel": 3,
        "sourceDescription": "进入战斗后，“剑舞”状态下每2秒获得1层“霞绡”。施展“王母挥袂”时消耗至多10层对目标及10尺内10个友方目标造成与消耗层数相关的治疗。当消耗不少于6层“霞绡”时，可使目标属于自身的“翔舞”和“上元点鬟”立刻生效。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 24985,
        "adaptation": "将霞绡积层后的范围治疗压缩为固定小额群疗，不另建剑舞资源。"
      },
      {
        "id": "yunchang_30780",
        "name": "敛襟",
        "description": "鹊踏枝冷却缩短2刻。",
        "skillMods": {
          "yunchang_quetazhi": {
            "cooldown": -2
          }
        },
        "sourceId": "30780",
        "sourceTalent": "敛襟",
        "sourceName": "敛襟",
        "sourceRole": "云裳心经",
        "sourceLevel": 7,
        "sourceDescription": "“鹊踏枝”充能时间降低2秒，效果期间被外功招式或普通攻击命中后立即回复自身5%气血最大值。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 14114,
        "adaptation": "保留鹊踏枝调息缩短，不加入按伤害类型触发的自疗。"
      },
      {
        "id": "yunchang_38576",
        "name": "寒籁",
        "description": "鹊踏枝的减伤提高至50%。",
        "skillSet": {
          "yunchang_quetazhi": {
            "power": 50
          }
        },
        "sourceId": "38576",
        "sourceTalent": "寒籁",
        "sourceName": "寒籁",
        "sourceRole": "云裳心经",
        "sourceLevel": 7,
        "sourceDescription": "施展“鹊踏枝”不再获得外功闪避效果，但使自身受到的伤害降低50%，自身[耐性]提高50%，持续6秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 14115,
        "adaptation": "保留确定50%减伤；本作没有耐性或闪避数值。"
      },
      {
        "id": "yunchang_30316",
        "name": "舞霁",
        "description": "风袖施放后，给目标12护盾，持续3刻。",
        "effect": {
          "shield": {
            "skill": "yunchang_fengxiu",
            "target": "target",
            "power": 12,
            "duration": 3
          }
        },
        "sourceId": "30316",
        "sourceTalent": "舞霁",
        "sourceName": "舞霁",
        "sourceRole": "云裳心经",
        "sourceLevel": 3,
        "sourceDescription": "“风袖低昂”效果期间，自身每次对目标施展治疗招式将回复目标10-11点(+[0.3072*最终治疗成效])气血值，每次额外治疗效果会使目标在该“风袖低昂”效果消失后获得化解自身最大气血值15%伤害的护盾（最多60%），持续5秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 16601,
        "adaptation": "将风袖期间累积的后续护盾压缩为一次固定护盾，避免新增叠层状态。"
      },
      {
        "id": "yunchang_24985",
        "name": "妍姿",
        "description": "翔鸾的持续治疗增加1次。",
        "skillMods": {
          "yunchang_xiangluan": {
            "hotTicks": 1
          }
        },
        "sourceId": "24985",
        "sourceTalent": "妍姿",
        "sourceName": "妍姿",
        "sourceRole": "云裳心经",
        "sourceLevel": 3,
        "sourceDescription": "根骨、体质提高10%。“上元点鬟”持续治疗增加3跳，每跳治疗递增18%，受到伤害时若血量低于60%会立刻触发2跳，每15秒最多触发一次。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 24983,
        "adaptation": "将上元的延长持续治疗合入翔鸾，不加入体质、递增和受击提前跳。"
      }
    ],
    "defaults": {
      "core": "yunchang_5888",
      "pool": [
        "yunchang_18475",
        "yunchang_18221",
        "yunchang_38576"
      ]
    }
  },
  "yijin": {
    "core": [
      {
        "id": "yijin_44405",
        "name": "六度",
        "description": "韦陀伤害提高22，但出招后多等1刻。",
        "skillMods": {
          "yijin_weituo": {
            "power": 22,
            "timeCost": 1
          }
        },
        "sourceId": "44405",
        "sourceTalent": "六度",
        "sourceName": "六度",
        "sourceRole": "易筋经",
        "sourceLevel": 1,
        "sourceDescription": "禅那值上限提升到6个。“韦陀献杵”“拿云式”会消耗所有禅那，并根据禅那值数量造成伤害。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 28342,
        "adaptation": "保留消耗更多禅那换来更重爆发；本作没有禅那，把更大资源投入表现为更长恢复。"
      },
      {
        "id": "yijin_14752",
        "name": "五识",
        "description": "罗汉金身的反弹提高25个百分点。",
        "skillMods": {
          "yijin_luohan": {
            "reflect": 25
          }
        },
        "sourceId": "14752",
        "sourceTalent": "五识",
        "sourceName": "五识",
        "sourceRole": "易筋经",
        "sourceLevel": 7,
        "sourceDescription": "“罗汉金身”反弹效果提高50%，效果期间受到伤害有20%几率使自身回复5%气血最大值。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 7432,
        "adaptation": "基础50%反弹提高50%相对收益为75%；不加入概率自疗。"
      },
      {
        "id": "yijin_45936",
        "name": "振磬",
        "description": "韦陀额外对目标相邻的其他敌人各造成16伤害。",
        "effect": {
          "splash": {
            "skill": "yijin_weituo",
            "radius": 1,
            "power": 16
          }
        },
        "sourceId": "45936",
        "sourceTalent": "振磬",
        "sourceName": "振磬",
        "sourceRole": "易筋经",
        "sourceLevel": 6,
        "sourceDescription": "“韦陀献杵”会额外命中目标5尺内2个目标，命中带有自身“横扫六合”效果的目标时，获得1点禅那，为目标添加[振磬]，持续3秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 28344,
        "adaptation": "保留韦陀额外命中邻近目标；不增加禅那与振磬状态。"
      }
    ],
    "pool": [
      {
        "id": "yijin_5915",
        "name": "身意",
        "description": "守缺式和韦陀献杵伤害各提高5。",
        "skillMods": {
          "yijin_shouque": {
            "power": 5
          },
          "yijin_weituo": {
            "power": 5
          }
        },
        "sourceId": "5915",
        "sourceTalent": "身意",
        "sourceName": "身意",
        "sourceRole": "易筋经",
        "sourceLevel": 7,
        "sourceDescription": "施展“守缺式”“拿云式”“韦陀献杵”后使自身8秒内会心几率提高10%，会心效果提高10%。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2967,
        "adaptation": "将指定招式后的会心收益合为相关攻击的固定伤害。"
      },
      {
        "id": "yijin_14758",
        "name": "静色",
        "description": "捉影式冷却缩短2刻。",
        "skillMods": {
          "yijin_zhuoying": {
            "cooldown": -2
          }
        },
        "sourceId": "14758",
        "sourceTalent": "静色",
        "sourceName": "静色",
        "sourceRole": "易筋经",
        "sourceLevel": 3,
        "sourceDescription": "“捉影式”变为2层充能技能，23秒充能时间。战斗状态下“捉影式”处于调息状态，4秒内未施展任何伤害招式，则使“捉影式”调息时间降低5秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 7482,
        "adaptation": "将捉影双充能和空档返还调息合为更短冷却。"
      },
      {
        "id": "yijin_38623",
        "name": "正念",
        "description": "普渡伤害提高4，施放距离增加1格。",
        "skillMods": {
          "yijin_pudu": {
            "power": 4,
            "range": 1
          }
        },
        "sourceId": "38623",
        "sourceTalent": "正念",
        "sourceName": "正念",
        "sourceRole": "易筋经",
        "sourceLevel": 5,
        "sourceDescription": "“擒龙诀”期间获得“正念”效果：不受减速效果影响。“罗汉棍法”距离增加2尺且伤害提高40%，“捉影式”首次施展无调息。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 23475,
        "adaptation": "保留罗汉棍法伤害与距离增强，集中到普渡，不另施擒龙诀。"
      },
      {
        "id": "yijin_44441",
        "name": "醍醐灌顶",
        "description": "韦陀献杵的施放距离增加1格。",
        "skillMods": {
          "yijin_weituo": {
            "range": 1
          }
        },
        "sourceId": "44441",
        "sourceTalent": "醍醐灌顶",
        "sourceName": "醍醐灌顶",
        "sourceRole": "易筋经",
        "sourceLevel": 5,
        "sourceDescription": "5点及以上禅那施展“韦陀献杵”“拿云式”，距离提升至12尺，召唤一个禅灵向前挥棍对自身前方15尺范围最多5个目标造成240-255点(+[7.7708*最终阳性内功攻击])阳性内功伤害，返还“千斤坠”1.5秒调息时间，禅灵每命中1个目标，则恢复1点禅那值。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 13423,
        "adaptation": "保留韦陀的长距离分支，不加入禅灵、群伤与资源返还。"
      },
      {
        "id": "yijin_16886",
        "name": "尘息",
        "description": "守缺式的禁疗持续时间增加1刻。",
        "skillMods": {
          "yijin_shouque": {
            "duration": 1
          }
        },
        "sourceId": "16886",
        "sourceTalent": "尘息",
        "sourceName": "尘息",
        "sourceRole": "易筋经",
        "sourceLevel": 7,
        "sourceDescription": "“守缺式”附带的[尘息]效果可叠加2层。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 437,
        "adaptation": "将守缺附带尘息叠两层的收益合并为本作禁疗窗口延长；完全禁疗本身仍为Demo设定。"
      },
      {
        "id": "yijin_37370",
        "name": "无可证",
        "description": "守缺式施放后，额外恢复自己8生命。",
        "effect": {
          "healAfter": {
            "skill": "yijin_shouque",
            "target": "self",
            "power": 8
          }
        },
        "sourceId": "37370",
        "sourceTalent": "无可证",
        "sourceName": "无可证",
        "sourceRole": "易筋经",
        "sourceLevel": 7,
        "sourceDescription": "“守缺式”“拿云式”命中敌方玩家时，获得[无可证]效果，并依据和目标侠士的体质差值造成伤害并回复自身气血值。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 16212,
        "adaptation": "保留守缺命中后的自身回复，不比较体质，也不限定侠士目标。"
      },
      {
        "id": "yijin_17730",
        "name": "金刚怒目",
        "description": "罗汉后6刻内，下一次韦陀伤害提高12。",
        "effect": {
          "combo": {
            "trigger": "yijin_luohan",
            "skill": "yijin_weituo",
            "power": 12,
            "duration": 6
          }
        },
        "sourceId": "17730",
        "sourceTalent": "金刚怒目",
        "sourceName": "金刚怒目",
        "sourceRole": "易筋经",
        "sourceLevel": 4,
        "sourceDescription": "“罗汉金身”提供的内功基础攻击效果提高至20%，效果期间造成伤害无视目标60%内功防御。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 440,
        "adaptation": "将罗汉期间的攻击与穿透增强集中为后续一次韦陀。"
      },
      {
        "id": "yijin_6590",
        "name": "净果",
        "description": "韦陀命中生命低于30%的目标，额外造成12伤害。",
        "effect": {
          "conditionalPower": {
            "skill": "yijin_weituo",
            "below": 0.3,
            "power": 12
          }
        },
        "sourceId": "6590",
        "sourceTalent": "净果",
        "sourceName": "净果",
        "sourceRole": "易筋经",
        "sourceLevel": 3,
        "sourceDescription": "“拿云式”命中血量低于30%的目标伤害提高15%。施展内功伤害招式有30%几率获得“拿云”效果：使自身无视目标气血百分比可立刻施展“拿云式”，最多可叠加3层。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 4544,
        "adaptation": "将拿云低血斩杀增伤合入现有爆发韦陀，不加入概率解锁拿云。"
      },
      {
        "id": "yijin_6587",
        "name": "无量波罗",
        "description": "捉影式的施放距离增加1格。",
        "skillMods": {
          "yijin_zhuoying": {
            "range": 1
          }
        },
        "sourceId": "6587",
        "sourceTalent": "无量波罗",
        "sourceName": "无量波罗",
        "sourceRole": "易筋经",
        "sourceLevel": 7,
        "sourceDescription": "“摩诃无量”招式有效距离提高4尺，若成功控制目标使目标无法施展轻功且受到罗汉棍法套路下招式伤害提高30%持续3秒，命中带有自身“横扫六合”效果的目标，使击倒和封轻功效果及易伤提高2秒。",
        "sourceVersion": "v20261030",
        "sourceUrl": "https://data.jx3box.com/talent/std/v20261030.json",
        "sourceIcon": 2974,
        "adaptation": "将摩诃无量的控制增距合入现有控制招捉影，不额外封轻功或易伤。"
      }
    ],
    "defaults": {
      "core": "yijin_44405",
      "pool": [
        "yijin_5915",
        "yijin_38623",
        "yijin_17730"
      ]
    }
  }
});
export const TALENTS = deepFreeze(Object.fromEntries(Object.entries(TALENT_BOOKS).flatMap(([role, value]) =>
  ['core', 'pool'].flatMap(tier => value[tier].map(entry => [entry.id, { ...entry, role, tier }])),
)));
const getBook = role => {
  const value = Object.hasOwn(TALENT_BOOKS, role) ? TALENT_BOOKS[role] : null;
  if (!value) throw new Error('这个心法没有可配置的奇穴。');
  return value;
};
export function getDefaultTalentLoadout(role) {
  const { core, pool } = getBook(role).defaults;
  return { core, pool: [...pool] };
}
export function validateTalentLoadout(role, input) {
  const value = getBook(role);
  if (!input || !value.core.some(talent => talent.id === input.core)) throw new Error('请选择本心法的一个核心奇穴。');
  if (!Array.isArray(input.pool) || input.pool.length !== 3 || new Set(input.pool).size !== 3 ||
      input.pool.some(id => !value.pool.some(talent => talent.id === id))) throw new Error('请从本心法的混池中选择三个不同奇穴。');
  return { core: input.core, pool: value.pool.filter(talent => input.pool.includes(talent.id)).map(talent => talent.id) };
}
export function normalizeTalentLoadout(role, input) {
  const value = getBook(role);
  const core = value.core.some(talent => talent.id === input?.core) ? input.core : value.defaults.core;
  const candidates = Array.isArray(input?.pool) ? input.pool : [];
  const pool = [];
  for (const id of [...candidates, ...value.defaults.pool, ...value.pool.map(talent => talent.id)]) {
    if (pool.length === 3) break;
    if (value.pool.some(talent => talent.id === id) && !pool.includes(id)) pool.push(id);
  }
  return { core, pool: value.pool.filter(talent => pool.includes(talent.id)).map(talent => talent.id) };
}
export function getTalentDefinitions(role, loadout = getDefaultTalentLoadout(role)) {
  const valid = validateTalentLoadout(role, loadout);
  return [valid.core, ...valid.pool].map(id => TALENTS[id]);
}
