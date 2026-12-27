/**
 * The file viewer's words in five languages, apart from the desk's: a page with a viewer alone
 * loads no other.
 */
export interface ViewerLabels {
  /** The viewer's bar, for a screen reader. */
  readonly bar: string;
  /** The room the file is shown in. */
  readonly document: string;
  /** One page, by its `{number}`. */
  readonly page: string;
  /** The field that says and takes the page's number. */
  readonly pageNumber: string;
  /** After that field: of how many, `{count}`. */
  readonly ofPages: string;
  readonly previousPage: string;
  readonly nextPage: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
  /** The menu of sizes, and its two that follow the room. */
  readonly zoom: string;
  readonly fitWidth: string;
  readonly fitPage: string;
  /** The switch between one page at a time and all under one another. */
  readonly onePage: string;
  readonly print: string;
  /** In the place of a page that could not be drawn. */
  readonly pageFailed: string;
  /** After the last page shown, where the file has more: `{shown}` of `{count}`. */
  readonly morePages: string;
  readonly play: string;
  readonly pause: string;
  /** The slider of the place in time. */
  readonly time: string;
  readonly mute: string;
  readonly unmute: string;
  readonly volume: string;
  readonly fullWindow: string;
  /** Where the size asks for more pixels than the drawings may have. */
  readonly softer: string;
  /** In the place of a video or a sound the browser cannot play. */
  readonly mediaFailed: string;
}

const en: ViewerLabels = {
  bar: 'View',
  document: 'Document',
  page: 'Page {number}',
  pageNumber: 'Page number',
  ofPages: '/ {count}',
  previousPage: 'Previous page',
  nextPage: 'Next page',
  zoomIn: 'Larger',
  zoomOut: 'Smaller',
  zoom: 'Size',
  fitWidth: 'Fit width',
  fitPage: 'Fit page',
  onePage: 'One page at a time',
  print: 'Print',
  pageFailed: 'This page could not be drawn.',
  morePages: 'The first {shown} pages are shown. This file has {count}.',
  play: 'Play',
  pause: 'Pause',
  time: 'Place in time',
  mute: 'Mute',
  unmute: 'Unmute',
  volume: 'Volume',
  fullWindow: 'Full screen',
  mediaFailed: 'This file cannot be played here.',
  softer: 'At this size it may look a little blurred.',
};

const ko: ViewerLabels = {
  bar: '보기',
  document: '문서',
  page: '{number}쪽',
  pageNumber: '쪽 번호',
  ofPages: '/ {count}쪽',
  previousPage: '이전 쪽',
  nextPage: '다음 쪽',
  zoomIn: '크게',
  zoomOut: '작게',
  zoom: '배율',
  fitWidth: '폭 맞춤',
  fitPage: '쪽 맞춤',
  onePage: '한 쪽씩 보기',
  print: '인쇄',
  pageFailed: '이 쪽을 그리지 못했습니다.',
  morePages: '여기에는 {shown}쪽까지 그립니다. 이 파일은 모두 {count}쪽입니다.',
  play: '재생',
  pause: '일시 정지',
  time: '재생 위치',
  mute: '소리 끄기',
  unmute: '소리 켜기',
  volume: '소리 크기',
  fullWindow: '전체 화면',
  mediaFailed: '이 파일은 여기에서 재생할 수 없습니다.',
  softer: '이 크기에서는 조금 흐리게 보일 수 있습니다.',
};

const vi: ViewerLabels = {
  bar: 'Xem',
  document: 'Tài liệu',
  page: 'Trang {number}',
  pageNumber: 'Số trang',
  ofPages: '/ {count}',
  previousPage: 'Trang trước',
  nextPage: 'Trang sau',
  zoomIn: 'Phóng to',
  zoomOut: 'Thu nhỏ',
  zoom: 'Cỡ hiển thị',
  fitWidth: 'Vừa chiều rộng',
  fitPage: 'Vừa trang',
  onePage: 'Xem từng trang',
  print: 'In',
  pageFailed: 'Không vẽ được trang này.',
  morePages: 'Chỉ hiển thị {shown} trang đầu. Tệp này có {count} trang.',
  play: 'Phát',
  pause: 'Tạm dừng',
  time: 'Vị trí phát',
  mute: 'Tắt tiếng',
  unmute: 'Bật tiếng',
  volume: 'Âm lượng',
  fullWindow: 'Toàn màn hình',
  mediaFailed: 'Không phát được tệp này ở đây.',
  softer: 'Ở cỡ này hình có thể hơi mờ.',
};

const uz: ViewerLabels = {
  bar: 'Koʻrish',
  document: 'Hujjat',
  page: '{number}-sahifa',
  pageNumber: 'Sahifa raqami',
  ofPages: '/ {count}',
  previousPage: 'Oldingi sahifa',
  nextPage: 'Keyingi sahifa',
  zoomIn: 'Kattalashtirish',
  zoomOut: 'Kichiklashtirish',
  zoom: 'Oʻlcham',
  fitWidth: 'Eniga moslash',
  fitPage: 'Sahifaga moslash',
  onePage: 'Bittadan sahifa',
  print: 'Chop etish',
  pageFailed: 'Bu sahifani chizib boʻlmadi.',
  morePages: 'Dastlabki {shown} sahifa koʻrsatilgan. Bu faylda {count} sahifa bor.',
  play: 'Ijro etish',
  pause: 'Pauza',
  time: 'Ijro joyi',
  mute: 'Ovozni oʻchirish',
  unmute: 'Ovozni yoqish',
  volume: 'Ovoz balandligi',
  fullWindow: 'Toʻliq ekran',
  mediaFailed: 'Bu faylni bu yerda ijro etib boʻlmaydi.',
  softer: 'Bu oʻlchamda biroz xira koʻrinishi mumkin.',
};

const kk: ViewerLabels = {
  bar: 'Көру',
  document: 'Құжат',
  page: '{number}-бет',
  pageNumber: 'Бет нөмірі',
  ofPages: '/ {count}',
  previousPage: 'Алдыңғы бет',
  nextPage: 'Келесі бет',
  zoomIn: 'Үлкейту',
  zoomOut: 'Кішірейту',
  zoom: 'Өлшемі',
  fitWidth: 'Еніне сыйғызу',
  fitPage: 'Бетке сыйғызу',
  onePage: 'Бір беттен көру',
  print: 'Басып шығару',
  pageFailed: 'Бұл бетті салу мүмкін болмады.',
  morePages: 'Алғашқы {shown} бет көрсетілген. Бұл файлда {count} бет бар.',
  play: 'Ойнату',
  pause: 'Кідірту',
  time: 'Ойнату орны',
  mute: 'Дыбысты өшіру',
  unmute: 'Дыбысты қосу',
  volume: 'Дыбыс деңгейі',
  fullWindow: 'Толық экран',
  mediaFailed: 'Бұл файлды мұнда ойнату мүмкін емес.',
  softer: 'Бұл өлшемде сәл бұлыңғыр көрінуі мүмкін.',
};

/** The viewer's words by language; `en` is what a language not held here falls back to. */
export const VIEWER_LABELS: Readonly<Record<'en' | 'ko' | 'vi' | 'uz' | 'kk', ViewerLabels>> = { en, ko, vi, uz, kk };

/** The viewer's words for a locale tag (`ko`, `ko-KR`), English for a language not held here. */
export function viewerLabelsFor(locale: string): ViewerLabels {
  const language = locale.toLowerCase().split(/[-_]/)[0] ?? '';
  return Object.hasOwn(VIEWER_LABELS, language) ? VIEWER_LABELS[language as 'en'] : en;
}
