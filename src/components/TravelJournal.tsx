import { useEffect, useRef } from 'react';
import { ALBUM_LIMIT, SUNSET_QUEST, photoCaption, type TravelJournal as Journal } from '../data/travelJournal';
import { ZONES } from '../data/zones';

export function TravelJournal({ journal, onClose }: { journal: Journal; onClose: () => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog ref={dialogRef} aria-labelledby="travel-journal-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      className="hd2d-panel m-auto max-h-[85vh] w-[min(92vw,42rem)] overflow-y-auto rounded-lg p-5 text-[#fff3d1] backdrop:bg-black/60">
      <header className="flex items-center justify-between gap-3">
        <h2 id="travel-journal-title" className="text-xl font-bold">Sổ ảnh</h2>
        <button type="button" onClick={onClose} className="hd2d-btn rounded px-3 py-1">Đóng</button>
      </header>

      <section className="mt-4" aria-label="Nhiệm vụ">
        <p className="text-sm">{journal.sunsetComplete ? 'Đã hoàn thành' : 'Nhiệm vụ'} · {SUNSET_QUEST.label}</p>
      </section>

      <section className="mt-4">
        <h3 className="font-bold">Bưu thiếp ({journal.postcards.length}/{ZONES.length})</h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {ZONES.map((zone) => {
            const postcard = journal.postcards.find(({ zoneId }) => zoneId === zone.id);
            return (
              <li key={zone.id} className="hd2d-panel-soft rounded p-2 text-sm">
                {postcard && (
                  <img src={postcard.image} alt="" className="mb-2 aspect-video w-full rounded object-cover" />
                )}
                <strong>{zone.name}</strong>
                <p className="text-xs text-[#d6c28f]">
                  {postcard ? `${postcard.time} · ${zone.wording[postcard.period]}` : 'Chụp một ảnh ở đây để nhận bưu thiếp.'}
                </p>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-4">
        <h3 className="font-bold">Album ({journal.photos.length}/{ALBUM_LIMIT})</h3>
        {journal.photos.length === 0 && <p className="mt-2 text-sm">Chưa có ảnh.</p>}
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {journal.photos.map((photo) => (
            <figure key={photo.id}>
              <img src={photo.image} alt="" loading="lazy" className="w-full rounded" />
              <figcaption className="mt-1 text-xs">{photoCaption(photo)}</figcaption>
            </figure>
          ))}
        </div>
      </section>
    </dialog>
  );
}
