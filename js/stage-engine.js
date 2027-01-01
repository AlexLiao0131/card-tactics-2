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
 ,
  campaign_road_approach:{"chapter":4,"title":{"zh":"不屬於誰的道路","en":"A Road Belonging to No One","ja":"誰のものでもない道"},"beats":[{"id":"04-approach","title":{"zh":"林道前方","en":"Before the forest road","ja":"林道の手前"},"lines":[{"type":"DIALOGUE","speaker":"旁白","text":"道路上往外走的人比往內走的人更多。有人帶著全家，有人只帶著一把鑰匙。","translations":{"en":"More people were leaving than coming in. Some brought their whole families; others carried nothing but a key.","ja":"道を外へ向かう人のほうが、内へ向かう人よりも多かった。家族全員を連れていく者もいれば、鍵を一本だけ持つ者もいた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦本以為離開水渠之後，便能找到一個有井、有床、有足夠食物的地方。可是走了半日，遇見的人無一不是在趕路。","translations":{"en":"Setan had thought that beyond the canal there would be a place with a well, a bed and enough to eat. But after half a day's walk, everyone they met was on the road.","ja":"セタンは水路を出れば、井戸と寝床と十分な食料のある場所にたどり着けると思っていた。だが半日歩いても、出会う人は誰もが先を急いでいた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"一輛車停在泥中，車輪下墊著碎石。男人試了幾次仍推不動，車上的老人抱著一袋衣物，神情麻木。一個孩子蹲在路旁，盯著瑟坦手裡那塊乾麵包。","translations":{"en":"A cart was stuck in mud, stones wedged beneath its wheel. A man had tried pushing it several times without success. An elderly passenger held a bundle of clothes, staring blankly. A child crouched beside the road, looking at the piece of dry bread in Setan's hand.","ja":"一台の荷車が泥にはまり、車輪の下に砕石が敷かれていた。男は何度押しても動かせず、荷車の老人は衣類の袋を抱え、茫然としていた。道端にしゃがむ子供が、セタンの手の乾いたパンをじっと見つめていた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦停了下來。","translations":{"en":"Setan stopped.","ja":"セタンは足を止めた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「拿去。」","translations":{"en":"“Here. Take it.”","ja":"「持っていって。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"孩子看了看身後的大人，等對方點頭才接過去，轉身分給另一個更小的孩子。","translations":{"en":"The child looked back at the adults and waited for a nod before accepting it, then turned and shared it with an even smaller child.","ja":"子供は後ろの大人を見て、うなずいてもらってから受け取り、振り返ってさらに幼い子供と分け合った。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"奧菲在前面等了一會。「你知道我們今天吃什麼嗎？」","translations":{"en":"Ophi waited ahead for a while. “Do you know what we're eating today?”","ja":"前方でしばらく待っていたオフィが言った。「今日、私たちが何を食べるか知ってる？」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「不知道。」","translations":{"en":"“I don't.”","ja":"「知らない。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「那就是了。下次至少問一聲。」","translations":{"en":"“Exactly. At least ask next time.”","ja":"「そういうこと。次からはせめて一言聞いて。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦以為她生氣，想道歉，卻見她從行囊裡摸出自己的食物，塞給瑟坦半塊。","translations":{"en":"Thinking Ophi was angry, Setan began to apologize, only to see her take food from her own pack and press half into Setan's hand.","ja":"怒らせたと思い、セタンは謝ろうとしたが、オフィは自分の荷物から食べ物を取り出し、半分をセタンに押しつけた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「不是不准你給。是別把所有人都餵飽了，最後還要別人抬你走。」","translations":{"en":"“I'm not telling you not to give. Just don't feed everyone else and leave us carrying you.”","ja":"「あげるなって言ってるんじゃない。みんなを満腹にして、最後に自分が担がれて歩く羽目になるなってこと。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"莉維亞走回來，蹲在車輪旁看了一陣。「把石頭換到這側，大家一起推。」","translations":{"en":"Livia came back and crouched beside the wheel to look it over. “Move the stones to this side. We'll push together.”","ja":"リヴィアが戻り、車輪のそばにしゃがんでしばらく見た。「石をこっち側へ移して、みんなで押しましょう。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"車終於離開泥坑。車主連聲道謝，告訴三人前方官道有人攔路，說是要查驗從王都來的人。究竟是哪一支軍隊，誰也說不準。另有一條繞過路障的林間舊路，但地勢較低，下雨容易積水。","translations":{"en":"At last the cart came free. Its owner thanked them repeatedly and told them that people were blocking the highway ahead, claiming to be checking travelers from the capital. No one knew whose army they belonged to. An old forest road went around the barricade, but the low ground flooded when it rained.","ja":"ようやく荷車は泥穴から抜けた。荷車の持ち主は何度も礼を言い、先の街道で王都から来た者を調べるという連中が道を塞いでいると話した。どの軍に属するかは誰にも分からない。検問を迂回する林の旧道もあるが、低地なので雨が降ると水がたまりやすいという。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「有王室命令嗎？」瑟坦問。","translations":{"en":"“Do they have royal orders?” Setan asked.","ja":"「王室の命令なのですか？」セタンが尋ねた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"車主一臉困惑。「我怎麼會知道？他們拿著槍，我們就停。」","translations":{"en":"The cart owner looked bewildered. “How would I know? They have spears, so we stop.”","ja":"持ち主は困惑した。「そんなこと、どうして分かる？ 槍を持っているから、こっちは止まるんだ。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦張口，想說凡有命令必有責任、關卡不得任意扣人。但宮裡同樣有人聲稱奉了父王的命令。瑟坦那天連父王在哪裡都不知道。","translations":{"en":"Setan opened their mouth, ready to say that orders carried responsibility and a checkpoint had no right to detain people arbitrarily. But people in the palace had claimed to be acting on the king's orders too. That day, Setan had not even known where the king was.","ja":"セタンは、命令には責任が伴い、関所で勝手に人を拘束してはならないと言いかけた。だが宮殿にも父王の命令だと言い張る者がいた。あの日、セタンは父王がどこにいるのかさえ知らなかった。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「我們往舊路走。」奧菲說。","translations":{"en":"“We'll take the old road,” Ophi said.","ja":"「旧道を行こう。」オフィが言った。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"車主連忙問能不能跟著。後面幾戶人聽見，也把行囊提了起來。","translations":{"en":"The cart owner hurriedly asked if they could follow. Several families behind them heard and picked up their belongings.","ja":"持ち主は慌ててついて行ってよいか尋ねた。後ろの数家族もそれを聞き、荷物を持ち上げた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"奧菲皺眉。「我們只有三個人，並不是護送隊。」","translations":{"en":"Ophi frowned. “There are only three of us. We're not an escort.”","ja":"オフィは眉をひそめた。「私たちは三人しかいない。護衛隊じゃないんだ。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"莉維亞沒有立即回答。她望著路邊的孩子，許久才說：「先看看那條路能不能走。」","translations":{"en":"Livia did not answer at once. She watched the children by the road, then said, “First let's see if there's a way through.”","ja":"リヴィアはすぐには答えなかった。道端の子供たちを見つめ、しばらくして言った。「まず、その道が通れるか確かめましょう。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"雨在中午落下。奧菲讓鷹先去察看，舊路外側有一段高地，穿過樹林便能繞到路障後方。可是低處還有一家人，正試著把一名行動不便的老人帶過泥濘地。","translations":{"en":"Rain fell at noon. Ophi sent her eagle ahead. Above the old road was a stretch of high ground; through the trees, it led behind the barricade. But below, a family was still trying to help an elderly person with limited mobility across the mud.","ja":"正午に雨が降り始めた。オフィが鷹を先に飛ばして偵察させると、旧道の外側に高地があり、林を抜ければ検問の裏に回れることが分かった。だが低地ではまだ一家が、足の不自由な老人をぬかるみの向こうへ連れていこうとしていた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"官道上的幾個攔路者發現人群離開，追了過來。其中一人掛著破舊軍用護具，另一人穿著普通皮甲。沒有人能從這些衣服證明他們究竟隸屬何方。","translations":{"en":"Several of the people blocking the highway saw the crowd leave and gave chase. One wore worn military gear; another, ordinary leather armor. None of their clothes proved who they belonged to.","ja":"街道を塞いでいた数人が人々の離脱に気づき、追ってきた。一人は古びた軍用の防具を、もう一人は普通の革鎧を身につけていた。その服装だけでは、誰にも彼らの所属を証明できなかった。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「回去！都回到大路上！」","translations":{"en":"“Go back! All of you, back to the highway!”","ja":"「戻れ！ 全員街道へ戻れ！」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"車主慌張地問：「我們只是想離開，為什麼不能走？」","translations":{"en":"The cart owner asked in alarm, “We're only trying to leave. Why can't we go?”","ja":"荷車の持ち主が慌てて尋ねた。「ただここを離れたいだけなのに、なぜ行ってはいけないんですか？」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「少廢話。放下行李，先過來。」","translations":{"en":"“Enough talk. Put down your baggage and come here.”","ja":"「つべこべ言うな。荷物を置いて、まずこっちへ来い。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"有人試圖向前解釋，對方一把推開他，舉起武器逼人後退。瑟坦認得這種姿態。宮中受訓的士兵曾在演習時以同樣的方式封住窄門。","translations":{"en":"Someone stepped forward to explain; the man shoved them aside and raised a weapon to drive people back. Setan recognized the stance. Soldiers trained at the palace had blocked narrow doorways the same way during drills.","ja":"説明しようと前に出た者を相手は押しのけ、武器を掲げて後退を迫った。セタンにはその構えに見覚えがあった。宮殿で訓練を受けた兵士たちは、演習で同じように狭い門を塞いでいた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"奧菲低聲說：「高地上沒有其他人，從那裡走。」","translations":{"en":"Ophi spoke quietly. “There's no one on the high ground. Go that way.”","ja":"オフィが低い声で言った。「高地にはほかに誰もいない。そこから行こう。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦看向低處。那家人的老人還沒走上來。","translations":{"en":"Setan looked down. The family's elderly member had not made it up yet.","ja":"セタンは低地を見た。あの一家の老人はまだ上がってきていなかった。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「如果現在走，他們會被留下。」","translations":{"en":"“If we go now, they'll be left behind.”","ja":"「今行けば、あの人たちは取り残される。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「那你打算怎樣？跑到人家面前說你很有道理？」","translations":{"en":"“What are you going to do? Go up to them and explain how reasonable you are?”","ja":"「じゃあどうする？ 向こうの前に出て、自分がどれだけ正しいか説明する？」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦望著地形。樹林邊的窄路一次只能通過少數人。只要有人先到高處接應，後面就不必一窩蜂跑進泥裡。","translations":{"en":"Setan studied the terrain. Only a few people could pass the narrow path beside the trees at a time. If someone reached the high ground first to receive them, the others would not all have to rush into the mud.","ja":"セタンは地形を見渡した。林の脇の狭い道は、一度に数人しか通れない。先に高地へ着いて迎える人がいれば、後ろの人々が一斉に泥へ駆け込む必要はなくなる。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「讓能走的人先沿高處過去，留兩個人在低處接老人。不要讓大家擠在一起。妳們能掩護最後一段嗎？」","translations":{"en":"“Send those who can walk along the high ground first. Leave two people below to help the elder. Don't let everyone bunch up. Can you cover the last stretch?”","ja":"「歩ける人を先に高地へ。二人は低地に残ってお年寄りを迎えて。みんなを密集させないで。最後の区間を援護してくれる？」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"奧菲微微挑眉。","translations":{"en":"Ophi raised an eyebrow.","ja":"オフィがわずかに眉を上げた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「你自己呢？」莉維亞問。","translations":{"en":"“And you?” Livia asked.","ja":"「あなたは？」リヴィアが尋ねた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「我去接他們，然後跟最後一個人一起撤。不留在這裡。」","translations":{"en":"“I'll help them, then leave with the last person. I won't stay here.”","ja":"「迎えに行って、最後の人と一緒に撤退する。ここには残らない。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"莉維亞看向奧菲，沒有替瑟坦回答。","translations":{"en":"Livia looked at Ophi without answering for Setan.","ja":"リヴィアはオフィを見たが、セタンに代わって答えることはなかった。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「可以試。」奧菲說，「但前提是你聽得見我的話。路被封住就換方向，不准跟人硬碰。」","translations":{"en":"“We can try,” Ophi said, “but only if you listen to me. If the route is blocked, change direction. No fighting them head-on.”","ja":"「やってみよう。」オフィが言った。「でも、私の言うことを聞けるのが条件だ。道を塞がれたら方向を変える。正面からぶつかっちゃだめだ。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦轉身對幾名大人說明路線。有人不肯相信，有人執意回官道。瑟坦沒有命令他們服從，只把已看見的風險說清楚。","translations":{"en":"Setan turned to explain the route to several adults. Some refused to believe it; others insisted on going back to the highway. Setan did not order them to obey, only explained the risks already in view.","ja":"セタンは振り返り、数人の大人に道筋を説明した。信じない者もいれば、どうしても街道へ戻ろうとする者もいた。セタンは従うよう命じず、見えている危険だけを説明した。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"終於，有三組尚未離開的平民願意沿高地撤退。","translations":{"en":"At last, three groups of civilians who had not yet left agreed to retreat along the high ground.","ja":"ようやく、まだ立ち去っていなかった三組の民間人が高地沿いに退くことに同意した。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"追來的人看見他們移動，舉起武器衝了過來。","translations":{"en":"When their pursuers saw them move, they raised their weapons and charged.","ja":"追ってきた連中が人々の移動に気づき、武器を掲げて突進してきた。"},"narration":true}]}]},
  campaign_road_departure:{"chapter":4,"title":{"zh":"不屬於誰的道路","en":"A Road Belonging to No One","ja":"誰のものでもない道"},"beats":[{"id":"04-departure","title":{"zh":"離開林道","en":"Beyond the forest road","ja":"林道を抜けて"},"lines":[{"type":"DIALOGUE","speaker":"旁白","text":"雨停時，三人已繞過路障。泥水濺滿瑟坦的衣襬，手腕也因扶人而酸痛。","translations":{"en":"By the time the rain stopped, the three had bypassed the barricade. Mud had splashed Setan's clothes, and their wrists ached from helping people along.","ja":"雨がやんだ頃には、三人は検問を迂回していた。セタンの衣服には泥水がはね、人を支えた手首も痛んでいた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"一名平民走過來，拉住瑟坦的手。「多虧了你。」","translations":{"en":"A civilian came over and took Setan's hand. “Thanks to you.”","ja":"一人の民間人が歩み寄り、セタンの手を取った。「あなたのおかげです。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦下意識站直，等著對方低頭行禮。可是對方只是用力握了一下，便急著回去照顧家人。","translations":{"en":"Setan straightened instinctively, expecting a bow. But the civilian simply squeezed their hand and hurried back to look after family.","ja":"セタンは反射的に背筋を伸ばし、相手が頭を下げるのを待った。だが相手は力強く手を握っただけで、家族の世話をするために急いで戻っていった。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"沒有稱呼，沒有禮節。瑟坦卻久久不能忘記那一下握手的力道。","translations":{"en":"No title, no ceremony. Yet Setan could not forget the strength of that handshake.","ja":"呼び名も、礼式もなかった。それでもセタンは、その握手の力強さをいつまでも忘れられなかった。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"莉維亞把水囊遞了過來。「你剛才做得不錯。」","translations":{"en":"Livia handed over her water flask. “You did well back there.”","ja":"リヴィアが水筒を差し出した。「さっきはよくやったわ。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「真的？」","translations":{"en":"“Really?”","ja":"「本当？」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「至少沒再說要留下來。」","translations":{"en":"“At least you didn't say you were staying behind again.”","ja":"「少なくとも、また残ると言わなかった。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"奧菲蹲在樹下檢查箭羽。「還有，你剛才喊得像個在操場上學指揮的小軍官。」","translations":{"en":"Ophi crouched beneath a tree, inspecting the fletching on her arrows. “And when you were shouting, you sounded like a junior officer learning to command on the drill field.”","ja":"オフィは木の下にしゃがみ、矢羽根を調べていた。「それと、さっきの号令は練兵場で指揮を習ってる若い士官みたいだったよ。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦心裡一緊。「很像嗎？」","translations":{"en":"Setan's heart tightened. “Did I?”","ja":"セタンの胸がきゅっと締まった。「そんなに似てた？」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「像是被人教過，還不太會用的那種。」","translations":{"en":"“Like someone who's been taught, but doesn't quite know how to use it yet.”","ja":"「教わったことはあるけど、まだ使いこなせていない感じ。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"奧菲沒有繼續追問。她將一支受潮的箭抽出來，嘆了口氣。","translations":{"en":"Ophi did not press the matter. She drew out a damp arrow and sighed.","ja":"オフィはそれ以上追及しなかった。湿った矢を一本抜き、ため息をついた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「我們耽擱了半天，又少了幾支箭。下一次要先想清楚，救人以後怎麼走。」","translations":{"en":"“We've lost half a day, and we're a few arrows down. Next time, think ahead about how we're getting out after helping people.”","ja":"「半日遅れたし、矢も何本か減った。次は人を助けた後どう進むか、先に考えておこう。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"莉維亞沉默片刻，點了頭。","translations":{"en":"Livia was quiet for a moment, then nodded.","ja":"リヴィアはしばらく黙ったのち、うなずいた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"此刻瑟坦才明白，剛才的選擇不是只靠一句好聽的話。莉維亞和奧菲為此用了自己的時間和物資，而那些物資原本有別的用途。","translations":{"en":"Only then did Setan understand that the choice they had made was not just a matter of saying something noble. Livia and Ophi had spent their own time and supplies, supplies intended for something else.","ja":"このとき初めてセタンは、先ほどの選択は立派な言葉一つで済むものではなかったと理解した。リヴィアとオフィは自分たちの時間と物資を使った。本来は別の目的に使うはずだった物資だ。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「我不知道他們為什麼要查驗。」瑟坦說。","translations":{"en":"“I don't know why they were checking people,” Setan said.","ja":"「なぜあの人たちが調べていたのか、私には分からない。」セタンが言った。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「我們也不知道。」莉維亞回答。","translations":{"en":"“Neither do we,” Livia replied.","ja":"「私たちにも分からないわ。」リヴィアが答えた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"「可如果真的是王都下的命令……」","translations":{"en":"“But if those really were orders from the capital…”","ja":"「でも、もし本当に王都の命令なら……」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦沒把話說完。","translations":{"en":"Setan left the thought unfinished.","ja":"セタンは言葉を最後まで続けなかった。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"奧菲望著遠處的路障。「那更要搞清楚是誰下的。穿著盔甲可不代表他說的是真的。」","translations":{"en":"Ophi looked back at the distant barricade. “Then we'd better find out who gave them. Wearing armor doesn't make what they say true.”","ja":"遠くの検問を見つめ、オフィが言った。「なら、誰が命令したのか、なおさら確かめないと。鎧を着ているからって、言ってることが本当とは限らないよ。」"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦記住了這句話。","translations":{"en":"Setan remembered those words.","ja":"セタンはその言葉を覚えておいた。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"分別前，車主提到前方舊道旁有一座供旅人歇腳的小石屋，附近或許還有人知道書庫方向的道路是否通行。三人準備前往打聽。車主說自己只走過一次，並不能保證如今還有人在。","translations":{"en":"Before they parted, the cart owner mentioned a small stone shelter for travelers beside the old road ahead. Someone nearby might know whether the road toward the library was open. The three decided to ask there. The owner said he had only passed that way once and could not promise anyone was still there.","ja":"別れ際、荷車の持ち主は、先の旧道脇に旅人が休める小さな石造りの小屋があると話した。近くには書庫へ向かう道が通れるか知る者がまだいるかもしれない。三人は聞きに行くことにした。持ち主は一度しか通ったことがなく、今も人がいるとは保証できないと言った。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"瑟坦最後一次望向散去的人群。那些平民並不是瑟坦的軍隊，也不是臣民名冊上的一串數字。他們只是想回家。","translations":{"en":"Setan looked one last time at the dispersing crowd. These civilians were not Setan's army, nor numbers in a royal register. They simply wanted to go home.","ja":"セタンは散り散りになっていく人々を最後に見送った。あの民間人はセタンの軍隊でも、臣民名簿に並ぶ数字でもなかった。ただ家に帰りたかったのだ。"},"narration":true},{"type":"DIALOGUE","speaker":"旁白","text":"離開林道後，三人繼續前往舊驛路。王都的命令是真是假，仍無答案。","translations":{"en":"After leaving the forest road, the three continued toward the old post road. Whether the orders from the capital were genuine remained unanswered.","ja":"林道を抜け、三人は旧街道へと進んでいった。王都の命令が真実かどうか、まだ答えはなかった。"},"narration":true}]}]}
});
  export const STAGE_SCRIPTS={
  campaign_road_trial:{"id":"campaign_road_trial","events":[{"id":"road_retry","once":true,"trigger":{"type":"ESCORT_RETRY"},"actions":[{"type":"DIALOGUE","speaker":"旁白","text":"林道撤離失敗。重新挑戰。","translations":{"en":"Evacuation from the forest road failed. Try again.","ja":"林道からの避難に失敗した。再挑戦しよう。"},"narration":true}]},{"id":"road_open","once":true,"trigger":{"type":"ROUND_START","round":1,"team":"PLAYER"},"actions":[{"type":"DIALOGUE","speaker":"瑟坦","text":"沿著高處走！不要全擠到同一段路上。","translations":{"en":"Stay on the high ground! Don’t crowd onto one stretch of road.","ja":"高地を進んで！ 同じ道に全員が密集しないように。"},"narration":false},{"type":"DIALOGUE","speaker":"奧菲","text":"我看得見的地方才叫安全。進林子之前先看清楚。","translations":{"en":"Only the places I can see are safe. Look carefully before entering the woods.","ja":"私の目が届く場所だけが安全だ。林に入る前に、よく確かめて。"},"narration":false}]},{"id":"road_first","once":true,"trigger":{"type":"ESCORT_PROGRESS","count":1},"actions":[{"type":"DIALOGUE","speaker":"平民","text":"還有人在後面！我們先去找能接應的人。","translations":{"en":"There are still people behind us! We’ll find someone who can receive them.","ja":"まだ後ろに人がいる！ 先に迎えてくれる人を探してくる。"},"narration":false}]},{"id":"road_last","once":true,"trigger":{"type":"ESCORT_PROGRESS","count":3},"actions":[{"type":"DIALOGUE","speaker":"瑟坦","text":"都過去了。莉維亞、奧菲，我們走！","translations":{"en":"They’re all through. Livia, Ophi, let’s go!","ja":"みんな通り抜けた。リヴィア、オフィ、行こう！"},"narration":false}]}]},
  ...Object.fromEntries(Object.entries(CAMPAIGN_STORY).map(([id,chapter])=>[id,{id,events:chapter.beats.map(b=>({id:b.id,trigger:{type:"STORY_BEAT",beat:b.id},once:true,actions:b.lines.map(line=>({type:"DIALOGUE",...line}))}))}])),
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
            const language=String(context.locale||"zh").toLowerCase().startsWith("en")?"en":String(context.locale||"zh").toLowerCase().startsWith("ja")?"ja":"zh";
            const speaker=({"瑟坦":{en:"Setan",ja:"セタン"},"莉維亞":{en:"Livia",ja:"リヴィア"},"奧菲":{en:"Ophi",ja:"オフィ"},"平民":{en:"Civilian",ja:"民間人"},"旁白":{en:"Narrator",ja:"ナレーション"}})[action.speaker]?.[language]??action.speaker;
            const line=action.translations?.[language]??action.text;context.log(action.type==="DIALOGUE"?`${speaker||""}：${line}`:action.text);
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
