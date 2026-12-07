interface TutorialModalProps {
  onClose: () => void;
}

export function TutorialModal({ onClose }: TutorialModalProps) {
  return (
    <div className="fixed inset-0 z-40 bg-[#060d1a]/65 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Hướng dẫn dạo bước"
        className="w-full max-w-md hd2d-panel rounded-sm p-6"
      >
        <h2 className="text-xl font-bold text-[#f7d87c] mb-1">
          Chào mừng đến Bãi biển Mỹ Khê!
        </h2>
        <p className="text-xs text-[#a9cbe3] mb-4">
          Hướng dẫn nhanh dành cho chuyến dạo biển đầu tiên
        </p>

        <ul className="space-y-3 text-sm text-[#f4efe0] mb-6">
          <li className="flex items-start gap-3">
            <span className="px-2 py-0.5 rounded-[2px] bg-[#1c3863] border border-[#d4af37] text-xs font-bold text-[#ffe28c] shrink-0">
              WASD / Mũi tên
            </span>
            <span>Giữ Shift khi di chuyển để chạy trên cạn. Dạo bước dọc lối đi bộ lát đá và bãi cát mịn (hoặc dùng cần điều khiển trên điện thoại).</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="px-2 py-0.5 rounded-[2px] bg-[#1c3863] border border-[#d4af37] text-xs font-bold text-[#ffe28c] shrink-0">
              Q / E & Chuột
            </span>
            <span>Xoay góc nhìn 90° quanh nhân vật và cuộn chuột để thu phóng khung cảnh.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="px-2 py-0.5 rounded-[2px] bg-[#1c3863] border border-[#d4af37] text-xs font-bold text-[#ffe28c] shrink-0">
              Phím E / Chạm
            </span>
            <span>Trò chuyện với Cô Ba bán dừa, Chú Tư ngư dân, du khách hoặc đọc bảng chỉ dẫn khi lại gần.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="px-2 py-0.5 rounded-[2px] bg-[#1c3863] border border-[#d4af37] text-xs font-bold text-[#ffe28c] shrink-0">
              Esc / P
            </span>
            <span>Mở menu tạm dừng để chỉnh âm lượng và chất lượng đồ họa.</span>
          </li>
          <li className="flex items-start gap-3">
            <span className="px-2 py-0.5 rounded-[2px] bg-[#1c3863] border border-[#d4af37] text-xs font-bold text-[#ffe28c] shrink-0">
              M
            </span>
            <span>Mở bản đồ Đà Nẵng để xem vị trí và đánh dấu một điểm đến.</span>
          </li>
        </ul>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            className="hd2d-btn-primary px-6 py-2 text-sm font-bold rounded-sm cursor-pointer"
          >
            Bắt đầu dạo biển
          </button>
        </div>
      </div>
    </div>
  );
}
