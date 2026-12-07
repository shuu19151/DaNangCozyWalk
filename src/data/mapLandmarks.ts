import { AVENUE_WALK_ANCHOR } from './eastSeaPark';
import { latLngToWorldXZ } from './mapRegions';
import { MY_KHE_BEACH_REGION } from './regions/myKheBeach';

export type LandmarkIconKind =
  | 'beach'
  | 'park'
  | 'avenue'
  | 'pagoda'
  | 'lighthouse'
  | 'peak'
  | 'bridge'
  | 'market'
  | 'district'
  | 'airport'
  | 'boats'
  | 'statue';

export interface MapLandmark {
  id: string;
  name: string;
  description: string;
  icon: LandmarkIconKind;
  /** World-space position (x = North, z = East) aligned with the orthographic map camera. */
  worldX: number;
  worldZ: number;
  /** Minimum map zoom level at which the label fades in to avoid clutter. */
  minZoom: number;
  /** Set when landmark lies inside a currently explorable region. */
  anchor?: { regionId: string; x: number; z: number };
  /** True for future/locked regions shown with faded style. */
  locked?: boolean;
}

function gps(lat: number, lng: number) {
  const [worldX, worldZ] = latLngToWorldXZ(lat, lng);
  return { worldX, worldZ };
}

export const mapLandmarks: MapLandmark[] = [
  // Explorable My Khe Beach & East Sea Park landmarks (exact 3D world coords)
  {
    id: 'east-sea-park',
    name: 'Công viên Biển Đông',
    description: 'Quảng trường lát đá hồng với tượng Mẹ Âu Cơ, ngay trước đại lộ Phạm Văn Đồng.',
    icon: 'park',
    worldX: 0,
    worldZ: -10,
    minZoom: 0.75,
    anchor: { regionId: MY_KHE_BEACH_REGION.id, x: 0, z: -10 },
  },
  {
    id: 'my-khe',
    name: 'Bãi biển Mỹ Khê',
    description: 'Bãi cát trắng mịn trải dài, nơi dạo biển, tắm nắng và bơi ngoài khơi.',
    icon: 'beach',
    worldX: -32,
    worldZ: 4.5,
    minZoom: 0.75,
    anchor: { regionId: MY_KHE_BEACH_REGION.id, x: -32, z: 4.5 },
  },
  {
    id: 'pham-van-dong',
    name: 'Đại lộ Phạm Văn Đồng',
    description: 'Con đường rợp bóng cọ nối thẳng từ Công viên Biển Đông ra cầu Sông Hàn.',
    icon: 'avenue',
    worldX: AVENUE_WALK_ANCHOR.x,
    worldZ: AVENUE_WALK_ANCHOR.z,
    minZoom: 1.45,
    anchor: { regionId: MY_KHE_BEACH_REGION.id, ...AVENUE_WALK_ANCHOR },
  },
  {
    id: 'bai-thuyen-thung',
    name: 'Bãi Thuyền Thúng',
    description: 'Nơi ngư dân kéo thuyền thúng lên bờ sau chuyến ra khơi sáng sớm.',
    icon: 'boats',
    worldX: 11.2,
    worldZ: 5.8,
    minZoom: 1.65,
    anchor: { regionId: MY_KHE_BEACH_REGION.id, x: 11.2, z: 5.8 },
  },

  // Real-GPS Da Nang landmarks on Sơn Trà peninsula
  {
    id: 'tien-sa-beach',
    name: 'Bãi biển Tiên Sa',
    description: 'Bãi biển yên bình ở mũi tây bắc bán đảo Sơn Trà, bên vịnh Đà Nẵng.',
    icon: 'beach',
    ...gps(16.1215, 108.2145),
    minZoom: 0.9,
    locked: true,
  },
  {
    id: 'tho-quang',
    name: 'Bến cá Thọ Quang',
    description: 'Âu thuyền và chợ cá nhộn nhịp nằm gọn phía tây cổ bán đảo Sơn Trà.',
    icon: 'boats',
    ...gps(16.0965, 108.2345),
    minZoom: 1.15,
    locked: true,
  },
  {
    id: 'linh-ung',
    name: 'Chùa Linh Ứng',
    description: 'Ngôi chùa trên sườn nam Sơn Trà với tượng Quan Thế Âm nhìn về biển Mỹ Khê.',
    icon: 'pagoda',
    ...gps(16.0998, 108.2778),
    minZoom: 0.8,
    locked: true,
  },
  {
    id: 'ban-co',
    name: 'Đỉnh Bàn Cờ',
    description: 'Điểm cao trên sống núi Sơn Trà phóng tầm mắt nhìn toàn thành phố.',
    icon: 'peak',
    ...gps(16.119, 108.276),
    minZoom: 1.25,
    locked: true,
  },
  {
    id: 'bai-bac',
    name: 'Bãi Bắc · InterContinental',
    description: 'Vịnh biển xanh ngọc nép mình giữa sườn bắc bán đảo Sơn Trà.',
    icon: 'beach',
    ...gps(16.1196, 108.3065),
    minZoom: 1.1,
    locked: true,
  },
  {
    id: 'bai-da',
    name: 'Bãi Đá (Sơn Trà)',
    description: 'Ghềnh đá tự nhiên tuyệt đẹp ở mũi phía nam bán đảo Sơn Trà.',
    icon: 'beach',
    ...gps(16.0975, 108.3045),
    minZoom: 0.95,
    locked: true,
  },
  {
    id: 'mui-nghe',
    name: 'Mũi Nghê',
    description: 'Cực đông của bán đảo Sơn Trà — nơi đón bình minh sớm nhất Đà Nẵng.',
    icon: 'lighthouse',
    ...gps(16.1165, 108.335),
    minZoom: 0.9,
    locked: true,
  },

  // Hàn River bridges & city landmarks (exact real GPS order: Thuận Phước -> Sông Hàn -> Cầu Rồng -> Trần Thị Lý)
  {
    id: 'thuan-phuoc',
    name: 'Cầu Thuận Phước',
    description: 'Cây cầu treo dây võng bắc qua cửa sông Hàn hướng ra vịnh Đà Nẵng.',
    icon: 'bridge',
    ...gps(16.0953, 108.2219),
    minZoom: 0.95,
    locked: true,
  },
  {
    id: 'han-river-bridge',
    name: 'Cầu Sông Hàn',
    description: 'Cây cầu quay biểu tượng nối thẳng đại lộ Phạm Văn Đồng với trung tâm Hải Châu.',
    icon: 'bridge',
    ...gps(16.0721, 108.2266),
    minZoom: 0.95,
    locked: true,
  },
  {
    id: 'cho-han-market',
    name: 'Chợ Hàn',
    description: 'Khu chợ truyền thống nhộn nhịp đặc sản miền Trung bên bờ tây sông Hàn.',
    icon: 'market',
    ...gps(16.0685, 108.2244),
    minZoom: 1.25,
    locked: true,
  },
  {
    id: 'dragon-bridge',
    name: 'Cầu Rồng',
    description: 'Cây cầu hình rồng vàng nổi tiếng bắc ngang sông Hàn, phun lửa cuối tuần.',
    icon: 'bridge',
    ...gps(16.0611, 108.2271),
    minZoom: 0.85,
    locked: true,
  },
  {
    id: 'tran-thi-ly',
    name: 'Cầu Trần Thị Lý',
    description: 'Cầu dây văng có trụ tháp nghiêng như cánh buồm vươn ra biển lớn.',
    icon: 'bridge',
    ...gps(16.0504, 108.2286),
    minZoom: 1.15,
    locked: true,
  },
  {
    id: 'airport',
    name: 'Sân bay Đà Nẵng',
    description: 'Cảng hàng không quốc tế nằm phía tây nam trung tâm thành phố.',
    icon: 'airport',
    ...gps(16.0539, 108.2028),
    minZoom: 1.15,
    locked: true,
  },
  {
    id: 'ngu-hanh-son-peak',
    name: 'Hướng Ngũ Hành Sơn',
    description: 'Năm ngọn núi đá vôi mờ sương phía nam trên đường về phố cổ Hội An.',
    icon: 'peak',
    worldX: -82,
    worldZ: 2,
    minZoom: 0.9,
    locked: true,
  },
];
