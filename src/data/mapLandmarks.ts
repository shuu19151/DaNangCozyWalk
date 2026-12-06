import { MY_KHE_BEACH_REGION } from './regions/myKheBeach';

// Hotspots use the same 1340 × 1024 coordinate space as the supplied SVG.
export interface MapLandmark {
  id: string;
  name: string;
  description: string;
  hotspot: { x: number; y: number; width: number };
  anchor?: { regionId: string; x: number; z: number };
}

function place(id: string, name: string, x: number, y: number, width: number, description: string): MapLandmark {
  return { id, name, description, hotspot: { x, y, width } };
}

export const mapLandmarks: MapLandmark[] = [
  place('tien-sa', 'Hải đăng Tiên Sa', 1034, 185, 157, 'Ngọn hải đăng trên bán đảo Sơn Trà nhìn ra biển.'),
  place('ban-co', 'Đỉnh Bàn Cờ', 729, 328, 125, 'Một điểm cao trên sống núi Sơn Trà nhìn xuống thành phố.'),
  place('linh-ung', 'Chùa Linh Ứng', 772, 509, 139, 'Ngôi chùa trên sườn Sơn Trà nhìn về bờ biển Mỹ Khê.'),
  place('hai-chau', 'Hải Châu', 361, 639, 87, 'Khu phố trung tâm nằm bên bờ tây sông Hàn.'),
  place('an-hai', 'An Hải', 532, 674, 69, 'Khu phố phía đông sông Hàn, giữa trung tâm và bờ biển.'),
  place('thanh-khe', 'Thanh Khê', 242, 662, 106, 'Khu phố ven Vịnh Đà Nẵng, phía tây trung tâm.'),
  place('hoa-cuong', 'Hòa Cường', 386, 824, 108, 'Khu dân cư phía nam trung tâm thành phố.'),
  place('dragon-bridge', 'Cầu Rồng', 403, 729, 93, 'Cây cầu hình rồng nối hai bờ sông Hàn.'),
  place('tran-thi-ly', 'Cầu Trần Thị Lý', 386, 784, 147, 'Cầu dây văng với trụ nghiêng như một cánh buồm.'),
  place('airport', 'Sân bay Đà Nẵng', 221, 754, 86, 'Sân bay quốc tế nằm phía tây nam trung tâm.'),
  place('thuan-phuoc', 'Cầu Thuận Phước', 361, 434, 155, 'Cây cầu treo bắc qua cửa sông Hàn.'),
  place('han-river-bridge', 'Cầu Sông Hàn', 433, 581, 126, 'Cầu nối trung tâm thành phố với bờ đông sông Hàn.'),
  {
    ...place('east-sea-park', 'Công viên Biển Đông', 621, 649, 217, 'Quảng trường lát đá hồng với tượng chim biển, ngay trước đại lộ.'),
    anchor: { regionId: MY_KHE_BEACH_REGION.id, x: 0, z: -11 },
  },
  {
    ...place('my-khe', 'Bãi biển Mỹ Khê', 629, 704, 174, 'Bãi cát Mỹ Khê, nơi có thể dạo biển và bơi ngoài khơi.'),
    anchor: { regionId: MY_KHE_BEACH_REGION.id, x: -43, z: 3.5 },
  },
];
