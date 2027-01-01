// Author-approved Chapter 3: standalone narrative, no battle simulation.
 const CAMPAIGN_STORY=Object.freeze({
   campaign_strangers:{
     chapter:3,title:{zh:"\u8239\u4e0a\u7684\u964c\u751f\u4eba",en:"Strangers on the Boat",ja:"\u821f\u306e\u4e0a\u306e\u77e5\u3089\u306a\u3044\u4eba\u305f\u3061"},
     beats:[
  {
    "id": "03-A",
    "title": {
      "zh": "\u4f60\u5011\u53eb\u4ec0\u9ebc\u540d\u5b57\uff1f",
      "en": "What are your names?",
      "ja": "\u540d\u524d\u306f\uff1f"
    },
    "lines": [
      {
        "speaker": "\u65c1\u767d",
        "text": "\u4e94\u4eba\u5750\u5728\u8239\u4e0a\uff0c\u96e2\u958b\u78da\u7aaf\uff0c\u6cbf\u8457\u897f\u6e20\u524d\u9032\u3002",
        "translations": {
          "en": "The five travel along the west canal, leaving the brick kiln behind.",
          "ja": "\u4e94\u4eba\u3092\u4e57\u305b\u305f\u821f\u306f\u30ec\u30f3\u30ac\u7aaf\u3092\u96e2\u308c\u3001\u897f\u306e\u6c34\u8def\u3092\u9032\u3093\u3060\u3002"
        },
        "narration": true
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u525b\u624d\u2026\u2026\u8b1d\u8b1d\u59b3\u5011\u3002",
        "translations": {
          "en": "Earlier\u2026 thank you both.",
          "ja": "\u3055\u3063\u304d\u306f\u2026\u2026\u3042\u308a\u304c\u3068\u3046\u3054\u3056\u3044\u307e\u3057\u305f\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u5594\uff0c\u9084\u77e5\u9053\u9053\u8b1d\u561b\u3002",
        "translations": {
          "en": "Oh, so you do know how to say thanks.",
          "ja": "\u3078\u3048\u3001\u304a\u793c\u306f\u8a00\u3048\u308b\u3093\u3060\u306d\u3002"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u8eab\u4e0a\u6709\u50b7\u55ce\uff1f",
        "translations": {
          "en": "Are you hurt?",
          "ja": "\u602a\u6211\u306f\u306a\u3044\uff1f"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6c92\u6709\u3002\u61c9\u8a72\u6c92\u6709\u3002",
        "translations": {
          "en": "No. I don't think so.",
          "ja": "\u3042\u308a\u307e\u305b\u3093\u3002\u305f\u3076\u3093\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u300c\u61c9\u8a72\u300d\uff1f\u9023\u81ea\u5df1\u53d7\u50b7\u90fd\u4e0d\u77e5\u9053\uff1f",
        "translations": {
          "en": "You don't think so? You don't even know if you're hurt?",
          "ja": "\u300c\u305f\u3076\u3093\u300d\uff1f \u81ea\u5206\u304c\u602a\u6211\u3057\u305f\u304b\u3082\u5206\u304b\u3089\u306a\u3044\u306e\uff1f"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6211\u6c92\u4e8b\uff01",
        "translations": {
          "en": "I'm fine!",
          "ja": "\u5927\u4e08\u592b\u3067\u3059\uff01"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u90a3\u5c31\u597d\u3002\u6211\u53eb\u8389\u7dad\u4e9e\u3002",
        "translations": {
          "en": "Good. I'm Livia.",
          "ja": "\u3088\u304b\u3063\u305f\u3002\u79c1\u306f\u30ea\u30f4\u30a3\u30a2\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u5967\u83f2\u3002",
        "translations": {
          "en": "Ophi.",
          "ja": "\u30aa\u30d5\u30a3\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u2026\u2026\u745f\u5766\u3002",
        "translations": {
          "en": "\u2026Setan.",
          "ja": "\u2026\u2026\u30bb\u30bf\u30f3\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u745f\u5766\uff1f\u6c92\u807d\u904e\u3002",
        "translations": {
          "en": "Setan? Never heard of you.",
          "ja": "\u30bb\u30bf\u30f3\uff1f \u805e\u3044\u305f\u3053\u3068\u306a\u3044\u306a\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u55ef\u3002",
        "translations": {
          "en": "Mm.",
          "ja": "\u3046\u3093\u3002"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u90a3\u4f60\u6709\u5730\u65b9\u80fd\u56de\u53bb\u55ce\uff1f",
        "translations": {
          "en": "Do you have somewhere to go back to?",
          "ja": "\u5e30\u308b\u5834\u6240\u306f\u3042\u308b\u306e\uff1f"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u2026\u2026\u6c92\u6709\u3002",
        "translations": {
          "en": "\u2026No.",
          "ja": "\u2026\u2026\u3042\u308a\u307e\u305b\u3093\u3002"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u9019\u6a23\u554a\u3002",
        "translations": {
          "en": "I see.",
          "ja": "\u305d\u3046\u2026\u2026\u3002"
        }
      },
      {
        "speaker": "\u65c1\u767d",
        "text": "\u8389\u7dad\u4e9e\u63d0\u5230\u5979\u5011\u63a5\u4e0b\u4f86\u8981\u5f80\u4e2d\u592e\u5716\u66f8\u9928\u7684\u65b9\u5411\u8d70\u3002",
        "translations": {
          "en": "Livia mentions that they are heading toward the Central Library.",
          "ja": "\u30ea\u30f4\u30a3\u30a2\u306f\u3001\u6b21\u306f\u4e2d\u592e\u56f3\u66f8\u9928\u306e\u65b9\u3078\u5411\u304b\u3046\u3068\u8a71\u3057\u305f\u3002"
        },
        "narration": true
      }
    ]
  },
  {
    "id": "03-B",
    "title": {
      "zh": "\u6cb3\u5cb8\u4f11\u6574",
      "en": "A rest on the riverbank",
      "ja": "\u5ddd\u5cb8\u3067\u3072\u3068\u4f11\u307f"
    },
    "lines": [
      {
        "speaker": "\u5967\u83f2",
        "text": "\u5148\u4e0a\u5cb8\u3002\u6211\u5f97\u770b\u770b\u9644\u8fd1\u6709\u6c92\u6709\u4eba\u3002",
        "translations": {
          "en": "Let's get ashore first. I need to see if anyone is nearby.",
          "ja": "\u307e\u305a\u5cb8\u306b\u4e0a\u304c\u308d\u3046\u3002\u8fd1\u304f\u306b\u8ab0\u304b\u3044\u306a\u3044\u304b\u898b\u3066\u304f\u308b\u3002"
        }
      },
      {
        "speaker": "\u4fd8\u865c\u7532",
        "text": "\u7d42\u65bc\u2026\u2026",
        "translations": {
          "en": "Finally\u2026",
          "ja": "\u3084\u3063\u3068\u2026\u2026\u3002"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u6162\u4e00\u9ede\u3002\u4f60\u7684\u817f\u9084\u597d\u55ce\uff1f",
        "translations": {
          "en": "Easy. How's your leg?",
          "ja": "\u3086\u3063\u304f\u308a\u3002\u811a\u306f\u5927\u4e08\u592b\uff1f"
        }
      },
      {
        "speaker": "\u4fd8\u865c\u4e59",
        "text": "\u4e0d\u7919\u4e8b\uff0c\u80fd\u8d70\u3002",
        "translations": {
          "en": "It's nothing. I can walk.",
          "ja": "\u5927\u3057\u305f\u3053\u3068\u306f\u306a\u3044\u3002\u6b69\u3051\u307e\u3059\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6211\u5011\u8981\u5728\u9019\u88e1\u7b49\u4eba\u55ce\uff1f",
        "translations": {
          "en": "Are we waiting for someone here?",
          "ja": "\u3053\u3053\u3067\u8ab0\u304b\u3092\u5f85\u3064\u3093\u3067\u3059\u304b\uff1f"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u7b49\u8ab0\uff1f",
        "translations": {
          "en": "Who?",
          "ja": "\u8ab0\u3092\uff1f"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u2026\u2026\u6c92\u4ec0\u9ebc\u3002",
        "translations": {
          "en": "\u2026No one.",
          "ja": "\u2026\u2026\u4f55\u3067\u3082\u306a\u3044\u3067\u3059\u3002"
        }
      }
    ]
  },
  {
    "id": "03-C",
    "title": {
      "zh": "\u8ffd\u5175",
      "en": "The pursuers",
      "ja": "\u8ffd\u3063\u624b"
    },
    "lines": [
      {
        "speaker": "\u5967\u83f2",
        "text": "\u8389\u7dad\u4e9e\uff0c\u6709\u4eba\u8ddf\u904e\u4f86\u4e86\u3002",
        "translations": {
          "en": "Livia, someone's following us.",
          "ja": "\u30ea\u30f4\u30a3\u30a2\u3001\u8ab0\u304b\u304c\u8ffd\u3063\u3066\u304d\u305f\u3002"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u78da\u7aaf\u90a3\u7fa4\u4eba\uff1f",
        "translations": {
          "en": "The people from the kiln?",
          "ja": "\u30ec\u30f3\u30ac\u7aaf\u306e\u9023\u4e2d\uff1f"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u770b\u8d77\u4f86\u662f\u3002\u9084\u771f\u4e0d\u6b7b\u5fc3\u3002",
        "translations": {
          "en": "Looks like it. They won't give up.",
          "ja": "\u305d\u3046\u307f\u305f\u3044\u3002\u3057\u3064\u3053\u3044\u306d\u3002"
        }
      },
      {
        "speaker": "\u4fd8\u865c\u7532",
        "text": "\u4ed6\u5011\u8ffd\u4f86\u4e86\uff1f\uff01",
        "translations": {
          "en": "They're coming after us?!",
          "ja": "\u8ffd\u3063\u3066\u304d\u305f\u306e\u304b\uff1f\uff01"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u5225\u614c\u3002\u5f80\u88e1\u9762\u8d70\u3002",
        "translations": {
          "en": "Stay calm. Move farther in.",
          "ja": "\u843d\u3061\u7740\u3044\u3066\u3002\u5965\u3078\u884c\u3053\u3046\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6211\u7559\u4e0b\u4f86\u64cb\u4f4f\u4ed6\u5011\uff01",
        "translations": {
          "en": "I'll stay and hold them off!",
          "ja": "\u6b8b\u3063\u3066\u98df\u3044\u6b62\u3081\u307e\u3059\uff01"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u4f60\uff1f",
        "translations": {
          "en": "You?",
          "ja": "\u3042\u306a\u305f\u304c\uff1f"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6211\u6709\u528d\uff01\u7e3d\u6bd4\u4ec0\u9ebc\u90fd\u4e0d\u505a\u597d\u5427\uff01",
        "translations": {
          "en": "I have a sword! Better than doing nothing!",
          "ja": "\u5263\u304c\u3042\u308a\u307e\u3059\uff01 \u4f55\u3082\u3057\u306a\u3044\u3088\u308a\u307e\u3057\u3067\u3059\uff01"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u4f60\u80fd\u6253\u8d0f\u4ed6\u5011\u55ce\uff1f",
        "translations": {
          "en": "Can you beat them?",
          "ja": "\u3042\u306e\u4eba\u305f\u3061\u306b\u52dd\u3066\u308b\uff1f"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6211\u2026\u2026",
        "translations": {
          "en": "I\u2026",
          "ja": "\u305d\u308c\u306f\u2026\u2026\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u90a3\u5c31\u5225\u6025\u8457\u901e\u5f37\u3002",
        "translations": {
          "en": "Then don't rush to prove yourself.",
          "ja": "\u306a\u3089\u3001\u7121\u8336\u3057\u306a\u304f\u3066\u3044\u3044\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u53ef\u662f\u7e3d\u8981\u6709\u4eba\u7559\u4e0b\uff01",
        "translations": {
          "en": "But someone has to stay behind!",
          "ja": "\u3067\u3082\u8ab0\u304b\u304c\u6b8b\u3089\u306a\u304d\u3083\uff01"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u2026\u2026\u4e0d\u4e00\u5b9a\u3002",
        "translations": {
          "en": "\u2026Not necessarily.",
          "ja": "\u2026\u2026\u305d\u3046\u3068\u306f\u9650\u3089\u306a\u3044\u3002"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u80fd\u4e00\u8d77\u8d70\uff0c\u5c31\u4e00\u8d77\u8d70\u3002",
        "translations": {
          "en": "If we can leave together, we leave together.",
          "ja": "\u4e00\u7dd2\u306b\u884c\u3051\u308b\u306a\u3089\u3001\u4e00\u7dd2\u306b\u884c\u3053\u3046\u3002"
        }
      }
    ]
  },
  {
    "id": "03-I",
    "title": {
      "zh": "\u4e00\u8d77\u96e2\u958b",
      "en": "Leave together",
      "ja": "\u4e00\u7dd2\u306b\u884c\u304f"
    },
    "lines": [
      {
        "speaker": "\u5967\u83f2",
        "text": "\u4ed6\u5011\u5f80\u53e6\u4e00\u908a\u53bb\u4e86\u3002\u73fe\u5728\u8d70\u3002",
        "translations": {
          "en": "They're heading the other way. Go now.",
          "ja": "\u9023\u4e2d\u306f\u53cd\u5bfe\u3078\u884c\u3063\u305f\u3002\u4eca\u306e\u3046\u3061\u306b\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u4e0d\u7528\u6253\u55ce\uff1f",
        "translations": {
          "en": "We don't have to fight?",
          "ja": "\u6226\u308f\u306a\u304f\u3066\u3044\u3044\u3093\u3067\u3059\u304b\uff1f"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u80fd\u4e0d\u6253\u5e79\u561b\u6253\uff1f\u8d70\u5566\uff01",
        "translations": {
          "en": "Why fight if we don't have to? Come on!",
          "ja": "\u6226\u308f\u305a\u306b\u6e08\u3080\u306a\u3089\u6226\u308f\u306a\u3044\uff01 \u3055\u3042\u884c\u304f\u3088\uff01"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u8ddf\u4e0a\u3002",
        "translations": {
          "en": "Keep up.",
          "ja": "\u3064\u3044\u3066\u304d\u3066\u3002"
        }
      },
      {
        "speaker": "\u65c1\u767d",
        "text": "\u745f\u5766\u5354\u52a9\u53e6\u5916\u5169\u540d\u7372\u6551\u8005\uff0c\u4e94\u4eba\u5faa\u5806\u6599\u68da\u5f8c\u7684\u5b89\u5168\u8def\u96e2\u958b\u3002",
        "translations": {
          "en": "Setan helps the other two survivors, and all five take the safe path behind the supply shed.",
          "ja": "\u30bb\u30bf\u30f3\u306f\u6551\u51fa\u3055\u308c\u305f\u4e8c\u4eba\u3092\u52a9\u3051\u3001\u4e94\u4eba\u306f\u8cc7\u6750\u5c0f\u5c4b\u306e\u88cf\u306e\u5b89\u5168\u306a\u9053\u3092\u901a\u3063\u3066\u96e2\u308c\u305f\u3002"
        },
        "narration": true
      }
    ]
  },
  {
    "id": "03-F",
    "title": {
      "zh": "\u6240\u6709\u4eba\u90fd\u5728",
      "en": "Everyone is here",
      "ja": "\u5168\u54e1\u305d\u308d\u3063\u305f"
    },
    "lines": [
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u90fd\u5230\u4e86\u55ce\uff1f",
        "translations": {
          "en": "Is everyone here?",
          "ja": "\u5168\u54e1\u305d\u308d\u3063\u305f\uff1f"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u90fd\u5728\u3002",
        "translations": {
          "en": "All here.",
          "ja": "\u305d\u308d\u3063\u3066\u308b\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u2026\u2026\u6240\u6709\u4eba\uff1f",
        "translations": {
          "en": "\u2026Everyone?",
          "ja": "\u2026\u2026\u5168\u54e1\uff1f"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u4e0d\u7136\u5462\uff1f",
        "translations": {
          "en": "Who else would be missing?",
          "ja": "\u307b\u304b\u306b\u8ab0\u304b\u3044\u305f\uff1f"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6c92\u4ec0\u9ebc\u3002\u592a\u597d\u4e86\u3002",
        "translations": {
          "en": "Nothing. Thank goodness.",
          "ja": "\u4f55\u3067\u3082\u306a\u3044\u3067\u3059\u3002\u3088\u304b\u3063\u305f\u3002"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u525b\u624d\u505a\u5f97\u4e0d\u932f\u3002",
        "translations": {
          "en": "You did well back there.",
          "ja": "\u3055\u3063\u304d\u306f\u3088\u304f\u9811\u5f35\u3063\u305f\u306d\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6211\u55ce\uff1f",
        "translations": {
          "en": "Me?",
          "ja": "\u79c1\u304c\uff1f"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u55ef\u3002\u4f60\u6709\u597d\u597d\u7167\u9867\u4ed6\u5011\u3002",
        "translations": {
          "en": "Yes. You took good care of them.",
          "ja": "\u3046\u3093\u3002\u4e8c\u4eba\u306e\u9762\u5012\u3092\u3088\u304f\u898b\u3066\u304f\u308c\u305f\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u6bd4\u7559\u4e0b\u4f86\u9001\u6b7b\u597d\u591a\u4e86\u3002",
        "translations": {
          "en": "Much better than staying behind to get yourself killed.",
          "ja": "\u6b7b\u306b\u306b\u6b8b\u308b\u3088\u308a\u305a\u3063\u3068\u3044\u3044\u3088\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u2026\u2026\u77e5\u9053\u4e86\u5566\u3002",
        "translations": {
          "en": "\u2026I get it.",
          "ja": "\u2026\u2026\u5206\u304b\u308a\u307e\u3057\u305f\u3002"
        }
      }
    ]
  },
  {
    "id": "03-G",
    "title": {
      "zh": "\u5206\u5225\u7684\u6642\u5019",
      "en": "Time to part",
      "ja": "\u5225\u308c\u306e\u6642"
    },
    "lines": [
      {
        "speaker": "\u65c1\u767d",
        "text": "\u5206\u5225\u524d\uff0c\u53d7\u50b7\u7684\u7372\u6551\u8005\u628a\u4e00\u5c0f\u584a\u4e7e\u9eb5\u5305\u4ea4\u7d66\u745f\u5766\u3002",
        "translations": {
          "en": "Before they part, the injured survivor gives Setan a small piece of dry bread.",
          "ja": "\u5225\u308c\u308b\u524d\u306b\u3001\u602a\u6211\u3092\u3057\u305f\u4eba\u304c\u30bb\u30bf\u30f3\u306b\u5c0f\u3055\u306a\u4e7e\u3044\u305f\u30d1\u30f3\u3092\u6e21\u3057\u305f\u3002"
        },
        "narration": true
      },
      {
        "speaker": "\u4fd8\u865c\u4e59",
        "text": "\u63a5\u4e0b\u4f86\u6211\u5011\u81ea\u5df1\u60f3\u8fa6\u6cd5\u3002\u771f\u7684\u8b1d\u8b1d\u4f60\u5011\u3002",
        "translations": {
          "en": "We'll find our own way from here. Thank you, truly.",
          "ja": "\u3053\u3053\u304b\u3089\u306f\u81ea\u5206\u305f\u3061\u3067\u4f55\u3068\u304b\u3057\u307e\u3059\u3002\u672c\u5f53\u306b\u3042\u308a\u304c\u3068\u3046\u3002"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u8def\u4e0a\u5c0f\u5fc3\u3002",
        "translations": {
          "en": "Take care on the road.",
          "ja": "\u9053\u4e2d\u3001\u6c17\u3092\u3064\u3051\u3066\u3002"
        }
      },
      {
        "speaker": "\u4fd8\u865c\u7532",
        "text": "\u4f60\u4e0d\u8ddf\u6211\u5011\u8d70\u55ce\uff1f",
        "translations": {
          "en": "Aren't you coming with us?",
          "ja": "\u4e00\u7dd2\u306b\u6765\u306a\u3044\u306e\u304b\uff1f"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6211\u2026\u2026\u9084\u6c92\u6709\u6c7a\u5b9a\u3002",
        "translations": {
          "en": "I\u2026 haven't decided yet.",
          "ja": "\u79c1\u306f\u2026\u2026\u307e\u3060\u6c7a\u3081\u3066\u3044\u307e\u305b\u3093\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u59b3\u8a72\u4e0d\u6703\u53c8\u60f3\u5e36\u4e0a\u4e00\u500b\u5427\uff1f",
        "translations": {
          "en": "Don't tell me you're taking another one along?",
          "ja": "\u307e\u3055\u304b\u3001\u307e\u305f\u4e00\u4eba\u9023\u308c\u3066\u3044\u304f\u6c17\uff1f"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u5982\u679c\u66ab\u6642\u6c92\u5730\u65b9\u53bb\uff0c\u53ef\u4ee5\u8ddf\u6211\u5011\u8d70\u4e00\u6bb5\u3002",
        "translations": {
          "en": "If you have nowhere to go for now, you can travel with us for a while.",
          "ja": "\u4eca\u306f\u884c\u304f\u5834\u6240\u304c\u306a\u3044\u306a\u3089\u3001\u3057\u3070\u3089\u304f\u79c1\u305f\u3061\u3068\u4e00\u7dd2\u306b\u6765\u3066\u3082\u3044\u3044\u3088\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u771f\u7684\u53ef\u4ee5\u55ce\uff1f",
        "translations": {
          "en": "Really?",
          "ja": "\u672c\u5f53\u306b\u3044\u3044\u3093\u3067\u3059\u304b\uff1f"
        }
      },
      {
        "speaker": "\u8389\u7dad\u4e9e",
        "text": "\u55ef\u3002",
        "translations": {
          "en": "Yes.",
          "ja": "\u3046\u3093\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u5148\u8aaa\u597d\uff0c\u6211\u5011\u53ef\u4e0d\u662f\u4f86\u904a\u5c71\u73a9\u6c34\u7684\u3002",
        "translations": {
          "en": "Just so you know, we're not out here sightseeing.",
          "ja": "\u5148\u306b\u8a00\u3063\u3066\u304a\u304f\u3051\u3069\u3001\u904a\u3073\u306b\u884c\u304f\u308f\u3051\u3058\u3083\u306a\u3044\u304b\u3089\u306d\u3002"
        }
      },
      {
        "speaker": "\u745f\u5766",
        "text": "\u6211\u4e0d\u6703\u62d6\u7d2f\u59b3\u5011\u3002",
        "translations": {
          "en": "I won't hold you back.",
          "ja": "\u8db3\u3092\u5f15\u3063\u5f35\u3063\u305f\u308a\u3057\u307e\u305b\u3093\u3002"
        }
      },
      {
        "speaker": "\u5967\u83f2",
        "text": "\u90a3\u6700\u597d\u3002",
        "translations": {
          "en": "You'd better not.",
          "ja": "\u305d\u3046\u3057\u3066\u3061\u3087\u3046\u3060\u3044\u3002"
        }
      },
      {
        "speaker": "\u65c1\u767d",
        "text": "\u5169\u540d\u7372\u6551\u8005\u5404\u81ea\u96e2\u53bb\uff0c\u745f\u5766\u3001\u8389\u7dad\u4e9e\u8207\u5967\u83f2\u91cd\u65b0\u8e0f\u4e0a\u65c5\u7a0b\u3002",
        "translations": {
          "en": "The two survivors go their separate ways. Setan, Livia and Ophi continue their journey.",
          "ja": "\u6551\u51fa\u3055\u308c\u305f\u4e8c\u4eba\u306f\u305d\u308c\u305e\u308c\u306e\u9053\u3078\u3002\u30bb\u30bf\u30f3\u3001\u30ea\u30f4\u30a3\u30a2\u3001\u30aa\u30d5\u30a3\u306f\u518d\u3073\u65c5\u3092\u59cb\u3081\u305f\u3002"
        },
        "narration": true
      }
    ]
  }
]   }
 });
 const scene=CAMPAIGN_STORY.campaign_strangers;
 export const STAGE_SCRIPTS={
   campaign_strangers:{
     id:"campaign_strangers",
     events:scene.beats.map(b=>({id:b.id,trigger:{type:"STORY_BEAT",beat:b.id},once:true,actions:b.lines.map(line=>({type:"DIALOGUE",...line}))}))
   },
  campaign_palace_escape:{
    id:"campaign_palace_escape",
    events:[
      {id:"palace_opening",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_opening"},once:true,actions:[
        {type:"DIALOGUE",speaker:"槍兵隊長",text:"殿下！西渠守備隊，就剩我們三個。正門走不了。陛下呢？"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"寢殿裡沒人。封門的倒說是奉父王的命令。"},
        {type:"DIALOGUE",speaker:"槍兵隊長",text:"那就先送您走。弟兄們，肩靠肩，別讓他們把我們拆開。"}
      ]},
      {id:"palace_bodyguard",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_bodyguard"},once:true,actions:[
        {type:"DIALOGUE",speaker:"德蘭",text:"別往寢殿回頭。槍兵一讓開，你就跟著我走。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"等一下。父王要是回寢殿呢？"}
      ]},
      {id:"palace_court",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_court"},once:true,actions:[
        {type:"DIALOGUE",speaker:"帝國劍兵",text:"殿下！自己人。我守陛下的寢殿，剛才接到令，要我把您攔在這裡。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"你看見父王了嗎？"},
        {type:"DIALOGUE",speaker:"帝國劍兵",text:"沒有。傳令的人我也不認得。側門還開著，我替槍兵看左邊。"}
      ]},
      {id:"palace_gate",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_gate"},once:true,actions:[
        {type:"DIALOGUE",speaker:"德蘭",text:"低頭！門邊那個弓手已經上弦了。剛才那箭擦著我耳朵過去。"},
        {type:"DIALOGUE",speaker:"帝國弓手",text:"那就讓他也低一次頭。從這兒能看見他，我有一箭的空檔。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"替我們掩護，我去開門。德蘭，跟上。"}
      ]},
      {id:"palace_finale_intro",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_finale_intro"},once:true,actions:[
        {type:"DIALOGUE",speaker:"禁衛長",text:"把門關上。殿下，回內殿去。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"父王在哪裡？你先回答我。"},
        {type:"DIALOGUE",speaker:"德蘭",text:"他不會答的。我拖住他，你去扳門閂。"}
      ]},
      {id:"palace_finale_retreat",trigger:{type:"TUTORIAL_DIALOGUE",beat:"palace_finale_retreat"},once:true,actions:[
        {type:"DIALOGUE",speaker:"禁衛長",text:"第二隊，上前！一個都別放走。"},
        {type:"DIALOGUE",speaker:"槍兵隊長",text:"德蘭，門只拉開一半。夠過一個人。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"你們先過。我替你們擋。"},
        {type:"DIALOGUE",speaker:"德蘭",text:"再等，門就落下來了。你出去，我們擋一會兒。"},
        {type:"DIALOGUE",speaker:"德蘭",text:"走，瑟坦。別回頭。"}
      ]}
    ]
  },
  campaign_west_canal:{
    id:"campaign_west_canal",events:[
      {id:"canal_open",trigger:{type:"TUTORIAL_DIALOGUE",beat:"canal_open"},once:true,actions:[
        {type:"DIALOGUE",speaker:"瑟坦",text:"（瑟坦混在逃難的人裡，還沒走到渡口，就和他們一起被押進了磚窯。）"},
        {type:"DIALOGUE",speaker:"莉維亞",text:"奧菲，燈別吹。等他轉過去，我從磚牆這邊摸到牢門。"}
      ]},
      {id:"canal_rescue",trigger:{type:"TUTORIAL_DIALOGUE",beat:"canal_rescue"},once:true,actions:[
        {type:"DIALOGUE",speaker:"莉維亞",text:"門開了。能走的先走。"},
        {type:"DIALOGUE",speaker:"瑟坦",text:"等等，裡面還有一個。她站不起來。"},
        {type:"DIALOGUE",speaker:"莉維亞",text:"你扶一邊，我扶另一邊。走。"},
        {type:"DIALOGUE",speaker:"奧菲",text:"走下面的拖船道。看到水閘旁那盞燈了嗎？守衛一放閘，那條路就沒了。"},
        {type:"DIALOGUE",speaker:"莉維亞",text:"那我們就走在最後。先叫他們過去，別回頭等我。"}
      ]}
    ]
  },
  prototype_script:{
    id:"prototype_script",
    events:[
      {
        id:"round3_reinforcement_demo",
        trigger:{type:"ROUND_START",round:3,team:"PLAYER"},
        once:true,
        actions:[
          {type:"LOG",text:"【事件框架測試】遠方傳來增援的腳步聲。"}
        ]
      }
    ]
  }
};

export const StageEngine=(()=>{
  const clone=value=>value==null?value:JSON.parse(JSON.stringify(value));
  function create(scriptId,initialObjectives=null){
    return {
      scriptId,
      fired:new Set(),
      flags:{},
      objectives:{
        victory:clone(initialObjectives?.victory??null),
        defeat:clone(initialObjectives?.defeat??null)
      },
      encounterState:null
    };
  }
  function scriptFor(state){
    return STAGE_SCRIPTS[state?.scriptId]||null;
  }
  function objectives(state,fallback=null){
    return {
      victory:state?.objectives?.victory??fallback?.victory??null,
      defeat:state?.objectives?.defeat??fallback?.defeat??null
    };
  }
  function setObjective(state,action){
    if(!state||!action)return null;
    if(action.objectives){
      if(Object.prototype.hasOwnProperty.call(action.objectives,"victory"))state.objectives.victory=clone(action.objectives.victory);
      if(Object.prototype.hasOwnProperty.call(action.objectives,"defeat"))state.objectives.defeat=clone(action.objectives.defeat);
      return objectives(state);
    }
    const target=String(action.target||"").toUpperCase();
    if(target!=="VICTORY"&&target!=="DEFEAT")return null;
    if(!Object.prototype.hasOwnProperty.call(action,"objective"))return null;
    state.objectives[target.toLowerCase()]=clone(action.objective);
    return objectives(state);
  }
  function pendingActions(state,predicate){
    const script=scriptFor(state);
    if(!script)return [];
    const actions=[];
    for(const item of script.events||[]){
      if(item.once&&state?.fired?.has(item.id))continue;
      for(const action of item.actions||[]){
        if(!predicate||predicate(action,item))actions.push(action);
      }
    }
    return actions;
  }
  function hasPendingSpawn(state,team){
    return pendingActions(state,action=>action.type==="SPAWN"&&(!team||action.team===team)).length>0;
  }
  function matches(trigger,event){
    if(!trigger||trigger.type!==event.type)return false;
    for(const [key,value] of Object.entries(trigger)){
      if(key==="type")continue;
      if(event[key]!==value)return false;
    }
    return true;
  }
  function encounterEventType(type){
    if(type==="ROUND_START")return globalThis.EncounterEngine?.TRIGGER?.ROUND_START||"ROUND_START";
    if(type==="ENTER_TILE")return globalThis.EncounterEngine?.TRIGGER?.TILE_ENTER||"TILE_ENTER";
    return null;
  }
  function triggerEncounter(state,event,context){
    if(!state?.encounterState||!globalThis.EncounterEngine?.trigger)return[];
    return EncounterEngine.trigger(state.encounterState,event,{
      map:context.map,units:context.units,createUnit:context.createEncounterUnit,
      onSpawn:context.onEncounterSpawn,pushLog:context.log
    });
  }
  // Shared world-event order: tile entry may move the actor before forest collection.
  // All environment/rule dependencies belong to their existing engines. UI / network
  // callers supply only the active battle context and mode-specific callbacks.
  function runBattleEvent(state,event,context){
    const {map,units,round,random,log,commit}=context;
    const unitRuntime=context.unitRuntime??globalThis.UnitRuntimeEngine;
    const effect=context.effectEngine??globalThis.EffectEngine;
    const field=context.fieldEngine??globalThis.BattlefieldFieldEngine;
    const shield=context.shieldEngine??globalThis.ColinShieldMobilityEngine;
    if(event?.type==="ENTER_TILE"&&event.unitId){
      const entered=units.find(u=>u.id===event.unitId);
      if(entered?.alive){
        field.handleEntry({map,units,round},entered,{random,log:msg=>log?.(msg,"BATTLE"),commit});
        event={...event,x:entered.x,y:entered.y,z:entered.z};
      }
      if(entered?.shieldPassengerId)shield.syncPassenger(units,entered,{movement:true});
      if(shield.shieldOccupied(entered))effect.removeEffectById(entered,"FULL_SHIELD_DEFENSE");
    }
    if((event?.type==="ROUND_START"||event?.type==="ENTER_TILE")&&map)
      unitRuntime.syncForestSouls(map,units,event?.round??round);
    return run(state,event,context);
  }
  function run(state,event,context){
    if(!state)return[];
    const script=scriptFor(state),executed=[];
    if(script){
      for(const item of script.events||[]){
        if(item.once&&state.fired.has(item.id))continue;
        if(!matches(item.trigger,event))continue;
        let ok=true;
        for(const condition of item.conditions||[]){
          if(condition.type==="UNIT_HP_BELOW"){
            const unit=context.units.find(u=>u.id===condition.unitId||u.character.id===condition.characterId);
            if(!unit||unit.hp/unit.character.combat.hp*100>=condition.percent)ok=false;
          }else if(condition.type==="FLAG"){
            if(state.flags[condition.key]!==condition.value)ok=false;
          }
        }
        if(!ok)continue;
        for(const action of item.actions||[]){
          if(action.type==="LOG"||action.type==="DIALOGUE"){
            if(action.type==="DIALOGUE")context.onDialogue?.(action);
            context.log(action.type==="DIALOGUE"?`${action.speaker||""}：${action.text}`:action.text);
          }else if(action.type==="SPAWN"){
            context.spawn(action);
          }else if(action.type==="SET_FLAG"){
            state.flags[action.key]=action.value;
          }else if(action.type==="SET_OBJECTIVE"){
            const active=setObjective(state,action);
            if(active)context.onObjectiveChanged?.(active,action);
          }
        }
        if(item.once)state.fired.add(item.id);
        executed.push(item.id);
        triggerEncounter(state,{
          type:globalThis.EncounterEngine?.TRIGGER?.SCRIPT||"SCRIPT",
          scriptEventId:item.id,
          sourceEventType:event?.type||null,
          round:event?.round,
          team:event?.team,
          flags:state.flags
        },context);
      }
    }
    const encounterType=encounterEventType(event?.type);
    if(encounterType){
      triggerEncounter(state,{...event,type:encounterType,flags:state.flags},context);
    }
    const progression=globalThis.EncounterEngine?.TRIGGER?.ENCOUNTER_PROGRESS;
    if(progression&&(event?.type==="UNIT_DEFEATED"||event?.type==="ROUND_START"))
      triggerEncounter(state,{...event,type:progression,flags:state.flags},context);
    return executed;
  }
    // Non-combat chapters consume the same once-only DIALOGUE actions, with no
  // map, units, card controller, victory condition, or battle initialization.
  function storyScene(id,locale="zh"){
    const chapter=CAMPAIGN_STORY[id];if(!chapter)return null;
    const lang=String(locale).toLowerCase().startsWith("en")?"en":String(locale).toLowerCase().startsWith("ja")?"ja":"zh";
    const names={
      "\u745f\u5766":{en:"Setan",ja:"\u30bb\u30bf\u30f3"},
      "\u8389\u7dad\u4e9e":{en:"Livia",ja:"\u30ea\u30f4\u30a3\u30a2"},
      "\u5967\u83f2":{en:"Ophi",ja:"\u30aa\u30d5\u30a3"},
      "\u4fd8\u865c\u7532":{en:"Survivor A",ja:"\u6551\u51fa\u8005A"},
      "\u4fd8\u865c\u4e59":{en:"Survivor B",ja:"\u6551\u51fa\u8005B"},
      "\u65c1\u767d":{en:"Narrator",ja:"\u30ca\u30ec\u30fc\u30b7\u30e7\u30f3"}
    };
    const state=create(id),lines=[];
    for(const beat of chapter.beats)run(state,{type:"STORY_BEAT",beat:beat.id},{
      units:[],log(){},onDialogue(action){lines.push({
        speaker:action.speaker,displaySpeaker:names[action.speaker]?.[lang]??action.speaker,
        text:action.translations?.[lang]??action.text,narration:action.narration===true,
        beat:beat.id,beatTitle:beat.title[lang]
      });}
    });
    return {id,chapter:chapter.chapter,title:chapter.title[lang],lines};
  }
  return Object.freeze({create,run,runBattleEvent,objectives,setObjective,pendingActions,hasPendingSpawn,storyScene});
})();
globalThis.STAGE_SCRIPTS=STAGE_SCRIPTS;
globalThis.StageEngine=StageEngine;
