// Lyrics for Spin without a language model: whole written lines, grouped by subject and by rhyme.
// The program only chooses and orders them, so a line is never ungrammatical, and the lines of
// one song always rhyme. `v` lines are for verses, `c` lines for choruses, `b` lines for bridges.

export const WORDS = {
  zh: {
    night: [
      {v: ["最后一班车 载着半城的灯光", "耳机里那首歌 又陪我走了一趟", "便利店的门 开了又合上", "影子走在前面 比我还要长", "路口的红灯 替我想了一想", "晚风翻过天桥 停在我肩膀"],
       c: ["就让这条夜路 一直通向天亮", "走慢一点没关系 反正有月亮", "没说完的话 都唱给风去讲", "城市那么大 总有一扇亮着的窗", "今晚不赶路 只陪自己流浪"],
       b: ["把手机调成静音 把心事轻轻放", "再过一个路口 就闻到早餐香"]},
      {v: ["雨停在十一点 街道慢慢变干", "出租车的尾灯 把积水点燃", "我数着楼上 还有几盏没关", "口袋里的钥匙 叮当响了一晚", "末班地铁开走 留下空的站", "楼下的猫醒着 看我走了一圈半"],
       c: ["夜再长一点 我也走得完", "所有的想念 都不用归还", "你在哪一盏灯下 和我说晚安", "风把这座城 轻轻地翻看", "等天边泛白 我就不再孤单"],
       b: ["影子短了又长 长了又短", "原来一个人走 也可以很勇敢"]},
    ],
    sea: [
      {v: ["单车靠在堤岸 车筐里装着阳光", "你脱掉鞋子 去追退潮的浪", "汽水冒着泡 把夏天摇晃", "晒红的鼻尖 还有一点点烫", "远处的灯塔 替晚归的船站岗", "海风吹乱头发 你笑得很响"],
       c: ["跟我去海边 看太阳落进海洋", "把烦恼都交给 下一个海浪", "沙滩上的名字 冲掉了又写上", "这个夏天很短 我们唱得很长", "别急着回家 星星正要登场"],
       b: ["等潮水退去 留下贝壳几双", "一人一半 藏进各自的行囊"]},
      {v: ["海鸥停在桅杆 看我们吃早餐", "贝壳贴着耳边 听见整个夏天", "你说浪的尽头 是另一个海湾", "草帽被风吹走 我们追到沙滩", "录音机里的歌 和潮水一样慢", "裤脚卷到膝盖 踩着水往前"],
       c: ["一二三 跳进这片蔚蓝", "影子留在沙滩 笑声留给傍晚", "就算明天会走散 今天也要灿烂", "浪一遍一遍 说着还不算晚", "海那么宽 我们就那么简单"],
       b: ["把这一刻拍下来 边角有点暗", "多年以后再看 依然很温暖"]},
    ],
    again: [
      {v: ["站台还是老样子 只刷了新的墙", "你提着旧皮箱 站在人群中央", "开口之前 我们都笑了一场", "你说头发短了 我说你没变样", "那年没寄的信 已经有一点泛黄", "街角那棵树 长到了二楼的窗"],
       c: ["好久不见 你还是我记得的模样", "绕了一大圈 又回到这个地方", "不问你去了哪 只问你过得怎样", "我们坐下来 把那些年慢慢讲", "原来有些人 走再远也不会忘"],
       b: ["错过的生日 一次点完蜡烛的光", "许一个愿望 下次别隔这么长"]},
      {v: ["老店的招牌 还挂在街角那端", "你点了同样的面 还是不要蒜", "窗外的梧桐 又绿了好几番", "我们聊起从前 把茶喝到很淡", "你笑起来的样子 和照片里一般", "末班车快到了 谁也没有起身看"],
       c: ["好久不见 一句话讲了一整晚", "错过的那些年 今天一次补完", "杯子碰一下 就当从没走散", "别说太迟 见到了就不算晚", "下一次见面 不要再等几年"],
       b: ["路灯亮起来 照着两个人的肩", "原来想念 一直都没有断"]},
    ],
    run: [
      {v: ["闹钟响第三遍 我把窗帘拉开", "鞋带系紧一点 楼梯两步并一块", "昨天摔的那跤 膝盖还有点歪", "拍一拍灰尘 当作一枚奖牌", "有人说太难 有人说别来", "我把这些话 踩成一段节拍"],
       c: ["向前跑 风会替我把路让开", "心跳那么快 像鼓声一排排", "跌倒了就再来 谁怕从头来", "我要的明天 我自己去摘", "别问终点在哪 我现在就很精彩"],
       b: ["深呼吸 数到三 把手张开", "整个世界 正在为我倒带"]},
      {v: ["地图上没有的路 我用脚步来画", "行李只有一件 装着不肯服输的傻", "雨点砸在脸上 我当它是礼花", "天桥底下的风 吹得衣角哗啦啦", "他们说的高墙 近看不过是篱笆", "手心里的汗 早晚会开成花"],
       c: ["出发吧 不用等谁先回答", "把心里那团火 烧到天涯", "就算摔得满身泥巴 笑一笑再出发", "全世界听着 我的声音在长大", "我就是自己的 那一匹黑马"],
       b: ["一步 两步 踩碎那些害怕", "回头看 来路已经开满了花"]},
    ],
    home: [
      {v: ["厨房的灯亮着 锅里咕嘟着汤", "妈妈问我瘦没瘦 又添了一勺糖", "阳台晒着被子 有太阳的香", "爸爸修着收音机 调到老地方", "门框上的刻度 停在我十岁那行", "窗外的蝉声 和小时候一样"],
       c: ["不管走多远 有一盏灯为我亮", "推开这扇门 所有疲惫都能放", "一碗热汤 胜过万水千山的风光", "想家的时候 就把这首歌轻轻唱", "你们在的地方 就是我的方向"],
       b: ["行李箱里 又塞满了家乡", "车开远了 还看见你们在挥手的方向"]},
      {v: ["巷子口的灯 坏了又修好几遍", "外婆的藤椅 摇着整个夏天", "蒲扇一下一下 把故事扇得很远", "搪瓷杯上的花 掉了一小片", "院子里的枣树 又结得很甜", "我长高的那年 她的背弯了一点"],
       c: ["时间你慢一点 让我多看几眼", "饭菜的香味 绕过了多少年", "我走过很多地方 最想回到这间", "有人在等我 这句话最温暖", "把旧日子折好 放在心里面"],
       b: ["电话那头说 家里一切都安全", "我知道那是 想我的另一种语言"]},
    ],
    love: [
      {v: ["你借我的那本书 折了好几页", "每一页的角落 都像你写的信笺", "咖啡凉了一半 我还没敢看你的眼", "窗外的雨 替我打着圆圈", "你说今天的云 像一只猫的脸", "我说是啊 其实只看见你在笑的侧面"],
       c: ["喜欢你 是藏不住的春天", "心里的小鹿 撞翻了一整片花田", "如果你也刚好 看向我这边", "就让这一秒 停成一百年", "我把所有的勇敢 都用在今天"],
       b: ["伞往你那边 偷偷斜了一点", "淋湿的肩膀 比糖还要甜"]},
      {v: ["第一次见面 你穿着白色的衣裳", "地铁晃了一下 你撞进我的目光", "我排练了很久 开场白还是忘光", "你递来一颗糖 说别那么紧张", "风吹过你头发 有柠檬的香", "从那天开始 我爱上了等在路旁"],
       c: ["牵着手 走过大街和小巷", "你是我平淡日子里 忽然的光", "不用说永远 就说明天老地方", "把你的名字 写进每一句歌唱", "两个人的影子 刚好一样长"],
       b: ["以后的四季 换你来陪我逛", "吵架了也不怕 我先把糖递上"]},
    ],
  },
  en: {
    night: [
      {v: ["Last train humming with the city light", "Every window holding someone else's night", "Streetlamp shadows running left to right", "Coffee going cold but it tastes all right", "Traffic turning red, then green, then white", "One more corner till the moon's in sight"],
       c: ["Take the long way home tonight", "Let the dark be soft and bright", "Nothing here we need to fight", "Hold the wheel and hold me tight", "We'll be gone before the light"],
       b: ["Turn the music up, let the worry go quiet", "If the road runs out, we'll be there to try it"]},
      {v: ["Neon on the puddles where the rain came down", "I know every shortcut in this sleepy town", "Taxi on the corner, no one else around", "Headphones on, I'm floating half above the ground", "Keys inside my pocket make a silver sound", "Lost a little something that I never found"],
       c: ["Walk with me till the sun comes round", "All my secrets underground", "Midnight wears a paper crown", "Oh, I love this empty town", "Sing it low and pass it down"],
       b: ["Somewhere someone's leaving on a kitchen light", "And it feels like maybe it's for me tonight"]},
    ],
    sea: [
      {v: ["Salt on your shoulders and the windows down", "Left all our worries on the edge of town", "Barefoot running where the waves come round", "Radio singing with a sandy sound", "Sun like a penny that we finally found", "Kites in the blue going round and round"],
       c: ["Take me where the tide comes in", "Salt and sunlight on my skin", "Let the summer just begin", "Every wave's a chance to win", "Jump, and let the water in"],
       b: ["When the lights come on along the pier", "I'll remember you exactly here"]},
      {v: ["Old blue bicycle against the wall", "Seagull shouting like he knows it all", "You wrote our names before the evening fall", "Water came and didn't mind at all", "Ice cream melting, and the shadows tall", "Lighthouse blinking out a lazy call"],
       c: ["Hey, the summer's ours to keep", "Run until the water's deep", "Dance till all the stars fall asleep", "Promises are never cheap", "Close your eyes and take the leap"],
       b: ["And if tomorrow washes it away", "We'll write it all again another day"]},
    ],
    again: [
      {v: ["Same old station with a brand new sign", "You had your suitcase and you looked just fine", "We both said nothing for the longest time", "Then you laughed, and it was still like mine", "Letters I never sent you, line by line", "Ten years folded in a glass of wine"],
       c: ["Look at you, you're still a friend of mine", "All those miles, and we still rhyme", "Pull up a chair and take your time", "Some old stars forget to shine", "But you and I, we're doing fine"],
       b: ["Don't tell me sorry, tell me how you've been", "Leave the door open, let the evening in"]},
      {v: ["Corner café with the crooked door", "Same two songs on the jukebox as before", "You take it black now, you used to take four", "Rain on the awning and it starts to pour", "We tell the stories that we told before", "Nobody's looking at the clock anymore"],
       c: ["Oh, it's good to see your face once more", "Drop your bags down on the floor", "What on earth was all that waiting for", "Knock again, I know that knock at the door", "Stay a while, and then stay some more"],
       b: ["Some roads bend so far they come back round", "Funny how the lost things all get found"]},
    ],
    run: [
      {v: ["Alarm goes off and I'm already gone", "Laces double-knotted since the crack of dawn", "They said slow down, I turned the engine on", "Scars on my knees, and I still belong", "Every no I heard, I put it in a song", "Been the underdog here all along"],
       c: ["Run, run, till the fear is gone", "Heart like a drum going on and on", "Fall down seven, I get up strong", "Tell the world I won't be long", "This is where I belong"],
       b: ["Breathe in, count three, let the whole thing go", "I was built for this, and now I know"]},
      {v: ["No map, no money, got a full tank of dreams", "Dust on the dashboard, patches on my jeans", "They built that wall up, nothing's what it seems", "I see the daylight coming through the seams", "Holding my nerve while the engine screams", "Lightning is only what the thunder means"],
       c: ["We go higher than we've ever been", "Louder now, let the lights come in", "Skin and bone and a stubborn grin", "Nobody told us we couldn't win", "So here we go, let the race begin"],
       b: ["One step, two steps, the ground starts to shake", "Every little crack is a promise I make"]},
    ],
    home: [
      {v: ["Kettle on the stove and it starts to sing", "Dog by the door when he hears the ring", "Marks on the wall from my tenth spring", "Dad fixing radios with a piece of string", "Mama asks questions about everything", "Porch light on, and the crickets sing"],
       c: ["Home is a door that is always swinging", "Home is the song that my mother's singing", "Far as I go, there's a bell still ringing", "Calling me back to where it's beginning", "Oh, there's a light, and it's always winning"],
       b: ["Suitcase heavy with the jars you packed", "I wave out the window till you're too small to wave back"]},
      {v: ["Grandma's chair is rocking on the wooden floor", "Pencil on the frame beside the kitchen door", "Apple tree is leaning like it did before", "Rain in the gutter, and we're warm indoors", "Same old recipe she never wrote for sure", "Stories from the days before the corner store"],
       c: ["Slow down, time, let me have one more", "One more evening on this floor", "I've seen cities, I've seen shores", "Nothing opens like that door", "This is what I'm singing for"],
       b: ["You say you're fine, and I say so am I", "We both know that's how we say I love you, goodbye"]},
    ],
    love: [
      {v: ["You lent me a book with a folded page", "I read that corner for about an age", "Two cold coffees and a quiet stage", "My heart's a bird, and you opened the cage", "Clouds like a cat, you said, on parade", "I only looked at the smile you made"],
       c: ["I could get used to this, I'm not afraid", "Standing right here in the mess we made", "Every color you bring will stay", "Say it again in your own sweet way", "Darling, I'd wait for you all day"],
       b: ["Umbrella leaning to your side of the street", "One wet shoulder never felt so sweet"]},
      {v: ["Train gave a shake and you fell in my view", "I had a speech, but it all fell through", "You passed me a candy, the wrapper was blue", "Said don't be nervous, I'm nervous too", "Lemon in your hair and a hole in your shoe", "Since then I've waited on corners for you"],
       c: ["It's you, it's you, it's always you", "Turning my grey into something new", "Don't promise forever, tomorrow will do", "Same time, same place, and the same old view", "Two long shadows, and one of them's you"],
       b: ["When we argue, I'll be the first one to call", "With a candy in my hand and my back to the wall"]},
    ],
  },
};

export const SUBJECTS = Object.keys(WORDS.en);

/** Numbers from 0 to 1 that are the same for the same seed. */
export function dice(seed) {
  let state = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled(list, roll) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** The words of one song: two verses, a chorus that returns, a bridge. `line` opens every chorus. */
export function writeLyrics(language, subject, roll, line = "") {
  const [first, second] = shuffled(WORDS[language][subject], roll);
  // The verses rhyme one way and the chorus and bridge the other, as in many songs.
  const verses = shuffled(first.v, roll), chorus = shuffled(second.c, roll).slice(0, 4);
  if (line) chorus.splice(0, 1, line);
  return [
    ["[Verse 1]", ...verses.slice(0, 4)],
    ["[Chorus]", ...chorus],
    ["[Verse 2]", ...verses.slice(4), ...shuffled(second.v, roll).slice(0, 2)],
    ["[Chorus]", ...chorus],
    ["[Bridge]", ...second.b],
    ["[Final Chorus]", ...chorus],
    ["[Outro]"],
  ].map((part) => part.join("\n")).join("\n\n");
}
