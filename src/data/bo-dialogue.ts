import type { BoExpression } from '../types/game';
import type { ZoneId } from './zones';

export interface BoDialogueLine {
  text: string;
  expression: BoExpression;
}

export interface BoDialogueEntry {
  id: string;
  zoneId?: ZoneId;
  tags: ReadonlyArray<
    | 'morning'
    | 'midday'
    | 'afternoon'
    | 'sunset'
    | 'night'
    | 'beach'
    | 'shoreline'
    | 'promenade'
    | 'food'
    | 'boats'
    | 'landmark'
    | 'rain'
    | 'general'
  >;
  lines: ReadonlyArray<BoDialogueLine>;
}

export interface BoDialogueContext {
  zoneId: ZoneId;
  hour24: number;
  isOnBeach: boolean;
  isNearShoreline: boolean;
  isNearFood: boolean;
  isNearBoats: boolean;
  isNearLandmark: boolean;
  isRaining: boolean;
}

/**
 * Editable Vietnamese dialogue lines for Bơ.
 * Tone: warm, cozy, observant, lightly playful (2-3 lines each).
 */
export const BO_DIALOGUE_ENTRIES: ReadonlyArray<BoDialogueEntry> = [
  {
    id: 'avenue-morning',
    zoneId: 'pham-van-dong',
    tags: ['morning', 'midday'],
    lines: [
      { text: 'Đi thêm một đoạn trên Phạm Văn Đồng là gặp mấy quán cà phê rồi nè.', expression: 'smile' },
      { text: 'Mình ghé mua hai ly rồi vừa đi vừa uống nha?', expression: 'laugh' },
    ],
  },
  {
    id: 'avenue-afternoon',
    zoneId: 'pham-van-dong',
    tags: ['afternoon', 'sunset'],
    lines: [
      { text: 'Bóng hàng cây đổ dài hết vỉa hè rồi kìa. Đi bên này mát hơn đó!', expression: 'smile' },
      { text: 'Nếu đi thẳng theo biển xanh, mình sẽ về phía cầu Sông Hàn ha?', expression: 'thoughtful' },
    ],
  },
  {
    id: 'avenue-night',
    zoneId: 'pham-van-dong',
    tags: ['night'],
    lines: [
      { text: 'Đèn xe nối nhau trên đại lộ, nhìn từ vỉa hè giống một dải đom đóm quá.', expression: 'surprised' },
      { text: 'Mình thong thả đi thôi, bên mấy mái hiên còn sáng đèn kìa.', expression: 'smile' },
    ],
  },
  {
    id: 'coastal-road-morning',
    zoneId: 'vo-nguyen-giap',
    tags: ['morning', 'midday', 'promenade'],
    lines: [
      { text: 'Đi dọc đường Võ Nguyên Giáp một bên là hàng dừa, một bên là biển xanh đã mắt ghê.', expression: 'smile' },
      { text: 'Đoạn đường uốn cong ôm theo vịnh nhìn xa tới tận chân núi Sơn Trà luôn đó!', expression: 'laugh' },
    ],
  },
  {
    id: 'coastal-road-afternoon',
    zoneId: 'vo-nguyen-giap',
    tags: ['afternoon', 'sunset', 'promenade'],
    lines: [
      { text: 'Chiều mát đi bộ trên vỉa hè Võ Nguyên Giáp nghe gió biển lùa qua rặng dừa thích thật.', expression: 'smile' },
      { text: 'Nhớ qua đường đúng vạch kẻ trắng nha, xe cộ chiều nay chạy cũng đông đó!', expression: 'thoughtful' },
    ],
  },
  {
    id: 'coastal-road-night',
    zoneId: 'vo-nguyen-giap',
    tags: ['night', 'promenade'],
    lines: [
      { text: 'Tối lên đèn, cả cung đường ven biển sáng rực soi xuống mặt đường đẹp xỉu.', expression: 'surprised' },
      { text: 'Tụi mình ghé trạm xe buýt hay dạo tiếp về phía Sơn Trà đây?', expression: 'smile' },
    ],
  },
  // Morning / Sunrise
  {
    id: 'morning-shore',
    tags: ['morning', 'beach', 'shoreline'],
    lines: [
      { text: 'Sáng sớm gió biển mát quá ha! Cát vẫn còn hơi ẩm từ đêm qua nữa.', expression: 'smile' },
      { text: 'Tụi mình đi dọc mép nước một vòng đi, lỡ ướt giày thì… tính sau!', expression: 'laugh' },
    ],
  },
  {
    id: 'morning-coffee',
    tags: ['morning', 'promenade'],
    lines: [
      { text: 'Trời bình minh kiểu này mà làm một ly cà phê muối thì đúng bài luôn.', expression: 'thoughtful' },
      { text: 'Đi dạo thêm xíu rồi ghé quán ven đường ngồi ngắm người ta tập thể dục nhé.', expression: 'smile' },
    ],
  },
  {
    id: 'morning-sun',
    tags: ['morning', 'general'],
    lines: [
      { text: 'Nắng sáng ở Mỹ Khê dịu ghê, chưa gắt tí nào hết.', expression: 'smile' },
      { text: 'Kính mình hơi mờ sương biển rồi nè, mà nhìn vẫn thấy rõ Sơn Trà đằng kia!', expression: 'laugh' },
    ],
  },

  // Midday
  {
    id: 'midday-shade',
    tags: ['midday', 'beach'],
    lines: [
      { text: 'Nắng trưa bắt đầu đứng bóng rồi, may mà mặc blazer khoác ngoài đỡ rát vai.', expression: 'thoughtful' },
      { text: 'Chút nữa tụi mình núp dưới bóng dừa nghỉ chân làm trái dừa tươi nha!', expression: 'smile' },
    ],
  },
  {
    id: 'midday-water',
    tags: ['midday', 'shoreline'],
    lines: [
      { text: 'Ủa nhìn màu nước kìa, xanh ngọc trong veo thấy cả bọt sóng lăn tăn luôn!', expression: 'surprised' },
      { text: 'Chờ mình chụp nhanh một tấm gửi khoe hội bạn đã.', expression: 'laugh' },
    ],
  },

  // Afternoon
  {
    id: 'afternoon-breeze',
    tags: ['afternoon', 'general'],
    lines: [
      { text: 'Chiều dịu gió rồi, đi chậm chậm thế này tự nhiên thấy đầu óc nhẹ tênh.', expression: 'smile' },
      { text: 'Mỗi lần mệt chỉ ước được dạo biển Đà Nẵng không cần nhìn đồng hồ thôi.', expression: 'thoughtful' },
    ],
  },
  {
    id: 'afternoon-stroll',
    tags: ['afternoon', 'promenade'],
    lines: [
      { text: 'Bên lối dạo này nhiều góc xinh xỉu, hàng dừa nghiêng nghiêng lên hình bao đẹp.', expression: 'smile' },
      { text: 'Bạn đi trước đi, mình vừa theo sau vừa canh góc chụp cho!', expression: 'laugh' },
    ],
  },

  // Sunset / Golden hour
  {
    id: 'sunset-sky',
    tags: ['sunset', 'general'],
    lines: [
      { text: 'Ơ kìa, bầu trời chuyển sang màu cam hồng đẹp quá trời luôn!', expression: 'surprised' },
      { text: 'Nắng hoàng hôn chiếu lên bán đảo Sơn Trà nhìn cứ như tranh vẽ vậy á.', expression: 'smile' },
      { text: 'Đứng lại ngắm thêm chút xíu nha, khoảnh khắc này qua nhanh lắm.', expression: 'thoughtful' },
    ],
  },
  {
    id: 'sunset-sand',
    tags: ['sunset', 'beach'],
    lines: [
      { text: 'Cát buổi chiều ấm ấm dễ chịu ghê, đi bộ cả tiếng cũng không mỏi.', expression: 'smile' },
      { text: 'Bóng hai đứa đổ dài ra tới tận mép sóng rồi kìa, nhìn buồn cười hông?', expression: 'laugh' },
    ],
  },

  // Night
  {
    id: 'night-lights',
    tags: ['night', 'general'],
    lines: [
      { text: 'Tối xuống đèn thành phố bên kia lên sáng rực, lấp lánh cả một góc trời luôn.', expression: 'surprised' },
      { text: 'Ngoài xa còn có mấy chấm đèn tàu câu mực nữa, yên bình ghê ha.', expression: 'smile' },
    ],
  },
  {
    id: 'night-sea',
    tags: ['night', 'shoreline'],
    lines: [
      { text: 'Nghe tiếng sóng ban đêm rõ hơn hẳn ban ngày luôn á.', expression: 'thoughtful' },
      { text: 'Gió hơi se lạnh rồi đó, may mà mình mang theo cái blazer rộng thùng thình này!', expression: 'laugh' },
    ],
  },
  {
    id: 'night-walk',
    tags: ['night', 'promenade'],
    lines: [
      { text: 'Đèn lồng quán xá bật lên nhìn ấm cúng quá, chẳng muốn về sớm chút nào.', expression: 'smile' },
      { text: 'Hay lát nữa tụi mình đi kiếm tô chè hay ly sữa đậu nành nóng nhé?', expression: 'thoughtful' },
    ],
  },

  // Food & café stalls
  {
    id: 'food-hungry-1',
    tags: ['food'],
    lines: [
      { text: 'Khoan đã… mùi gì thơm dữ vậy ta? Mình nghe mùi đồ nướng với bánh mì giòn!', expression: 'surprised' },
      { text: 'Tự nhiên bụng kêu rột rột rồi nè, bạn có thấy đói giống mình hông?', expression: 'laugh' },
    ],
  },
  {
    id: 'food-hungry-2',
    tags: ['food'],
    lines: [
      { text: 'Đi qua hàng quán mà không tấp vô là có lỗi với cái bụng lắm đó nha.', expression: 'laugh' },
      { text: 'Một ổ bánh mì nóng hoặc ly trà đào sả là hồi đầy năng lượng liền!', expression: 'smile' },
    ],
  },
  {
    id: 'food-coconut',
    tags: ['food', 'beach'],
    lines: [
      { text: 'Nước dừa ướp lạnh uống ngay sát biển lúc nào cũng ngọt hơn bình thường á.', expression: 'smile' },
      { text: 'Hồi nãy đi ngang mình tia được mấy trái dừa xiêm xanh mướt luôn!', expression: 'laugh' },
    ],
  },

  // Basket boats / fishermen
  {
    id: 'boats-thung',
    tags: ['boats'],
    lines: [
      { text: 'Mấy chiếc thuyền thúng tròn vo nằm trên cát nhìn dễ thương ghê.', expression: 'smile' },
      { text: 'Mình từng thử tưởng tượng chèo thuyền thúng… chắc xoay vòng vòng tại chỗ quá!', expression: 'laugh' },
    ],
  },

  // Landmarks / Signboards
  {
    id: 'landmark-sontra',
    tags: ['landmark'],
    lines: [
      { text: 'Nhìn hướng bắc là thấy tượng Quan Thế Âm trắng tinh trên sườn Sơn Trà kìa.', expression: 'thoughtful' },
      { text: 'Còn quay về hướng nam xa xa là năm đỉnh Ngũ Hành Sơn mờ trong sương đó!', expression: 'smile' },
    ],
  },
  {
    id: 'landmark-bridge',
    tags: ['landmark', 'promenade'],
    lines: [
      { text: 'Bên kia phố là sông Hàn với cầu Trần Thị Lý dáng cánh buồm cao vút á.', expression: 'smile' },
      { text: 'Đà Nẵng hay ở chỗ biển, núi, sông, cầu gì cũng gom chung một khung hình.', expression: 'thoughtful' },
    ],
  },

  // Rain (ready for any weather system toggle)
  {
    id: 'rain-umbrella',
    tags: ['rain'],
    lines: [
      { text: 'Ủa mưa rồi hả? Cái dù mình để… ở nhà cho khỏi ướt rồi đó!', expression: 'laugh' },
      { text: 'Tụi mình tấp vô mái hiên quán cà phê trú xíu nha, kẻo ướt hết kính mình mất.', expression: 'surprised' },
    ],
  },

  // Cozy general fallbacks
  {
    id: 'general-bracelet',
    tags: ['general'],
    lines: [
      { text: 'Chiếc vòng bạc nhỏ này mình hay đeo mỗi lần đi dạo biển, bắt nắng lấp lánh lắm.', expression: 'smile' },
      { text: 'Bạn cứ đi bất cứ đâu bạn thích, mình đi ngay phía sau nha!', expression: 'smile' },
    ],
  },
  {
    id: 'general-cats',
    tags: ['general', 'promenade'],
    lines: [
      { text: 'Hồi nãy bạn có thấy mấy bé mèo lang thang quanh hiên quán không?', expression: 'surprised' },
      { text: 'Lông mượt mà còn dạn người nữa, đúng kiểu mèo hưởng gió biển Đà Nẵng!', expression: 'laugh' },
    ],
  },
  {
    id: 'general-crabs',
    tags: ['general', 'beach'],
    lines: [
      { text: 'Cẩn thận dưới chân nha, thỉnh thoảng có mấy chú cua nhỏ chạy ngang qua cát đó.', expression: 'smile' },
      { text: 'Chạy ngang nhanh xỉu, mình chưa kịp giơ điện thoại là trốn mất tiêu rồi!', expression: 'laugh' },
    ],
  },
];

export function getBoFriendshipLabel(points: number): string {
  if (points >= 60) return 'Bạn đồng hành thân thiết';
  if (points >= 30) return 'Hay dạo biển cùng nhau';
  if (points >= 12) return 'Càng đi càng hợp cạ';
  return 'Bạn đồng hành';
}

/**
 * Picks a contextual Vietnamese dialogue entry for Bơ while rotating so she does not repeat recently shown lines.
 */
export function pickBoDialogue(
  ctx: BoDialogueContext,
  recentIds: string[],
): BoDialogueEntry {
  const timeTag: 'morning' | 'midday' | 'afternoon' | 'sunset' | 'night' =
    ctx.hour24 >= 5 && ctx.hour24 < 10.5
      ? 'morning'
      : ctx.hour24 >= 10.5 && ctx.hour24 < 14.5
        ? 'midday'
        : ctx.hour24 >= 14.5 && ctx.hour24 < 17.0
          ? 'afternoon'
          : ctx.hour24 >= 17.0 && ctx.hour24 < 19.2
            ? 'sunset'
            : 'night';

  const zoneEntries = BO_DIALOGUE_ENTRIES.filter((entry) => entry.zoneId === ctx.zoneId);
  const entries = zoneEntries.length > 0
    ? zoneEntries
    : BO_DIALOGUE_ENTRIES.filter((entry) => !entry.zoneId);
  const scored = entries.map((entry) => {
    let score = 0;
    if (ctx.isRaining && entry.tags.includes('rain')) score += 10;
    if (!ctx.isRaining && entry.tags.includes('rain')) score -= 100;
    if (ctx.isNearFood && entry.tags.includes('food')) score += 5;
    if (ctx.isNearBoats && entry.tags.includes('boats')) score += 4.5;
    if (ctx.isNearLandmark && entry.tags.includes('landmark')) score += 4;
    if (entry.tags.includes(timeTag)) score += 3.2;
    if (ctx.isNearShoreline && entry.tags.includes('shoreline')) score += 2.2;
    if (ctx.isOnBeach && entry.tags.includes('beach')) score += 1.6;
    if (!ctx.isOnBeach && entry.tags.includes('promenade')) score += 1.6;
    if (entry.tags.includes('general')) score += 0.6;

    // Heavily penalize recently spoken entries so Bơ rotates cleanly without repeating
    const recentIdx = recentIds.indexOf(entry.id);
    if (recentIdx >= 0) {
      score -= 12 - recentIdx * 0.6;
    }
    return { entry, score };
  });

  scored.sort((a, b) => b.score - a.score);
  const topScore = scored[0]?.score ?? 0;
  const topBand = scored.filter((s) => s.score >= topScore - 1.2);
  const pick = topBand[Math.floor(Math.random() * topBand.length)] ?? scored[0];
  return pick.entry;
}
