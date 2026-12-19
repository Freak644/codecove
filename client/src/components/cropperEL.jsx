import { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import Cropper from "react-easy-crop";
import { mngCrop } from "../lib/toggleTheme";
/* less known but lovely poem
    A little bird with feathers bright,
    Sat singing on a tree so high,
    It sang of joy, it sang of light,
    And taught the world to never sigh.
*/
export default function CropperEL({ prevImg }) {
  const { setURL, setIMG, cropLoading, cropReady } = mngCrop();
  const image = useRef(null);
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [imageLoaded, setImageLoaded] = useState(false);
  const [pixelCrop, setPixelCrop] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [isProcessing, setProcessing] = useState(false);

  function imageError() {
    if (mngCrop.getState().fileURL !== prevImg) return;
    setURL(null);
    toast.error("Could not open this image. Please choose another photo.");
  }

  // A resize can supply crop coordinates before the media load event.
  useEffect(() => {
    if (cropLoading && imageLoaded && pixelCrop) cropReady(prevImg);
  }, [cropLoading, imageLoaded, pixelCrop, cropReady, prevImg]);

  async function saveCrop() {
    if (cropLoading || !pixelCrop || !image.current || isProcessing) return;
    setProcessing(true);
    try {
      // The crop coordinates are already in natural pixels. Reuse the loaded image.
      const { x, y, width, height } = pixelCrop;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d").drawImage(image.current, x, y, width, height, 0, 0, width, height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/webp", 0.7));
      if (mngCrop.getState().fileURL !== prevImg) return;
      if (!blob) throw new Error("Empty crop");
      setIMG(new File([blob], "avatar.webp", { type: blob.type }));
      setURL(null);
    } catch {
      toast.error("Could not crop this photo. Try again or choose another image.");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="mainCroperDiv fixed inset-0 z-30 flex items-center justify-center bg-black/80 backdrop-blur-md">
      <div className="innerDiv relative size-96 max-w-[96vw] max-h-[96dvh] bg-white/10 backdrop-blur-lg rounded-lg overflow-hidden shadow px-3">
        <Cropper
          image={prevImg}
          setImageRef={ref => { image.current = ref.current; }}
          mediaProps={{ onError: imageError }}
          crop={crop}
          zoom={zoom}
          aspect={1}
          cropShape="round"
          showGrid={false}
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onMediaLoaded={() => setImageLoaded(true)}
          onCropComplete={(_, pixels) => {
            if (pixels.width && pixels.height) setPixelCrop(pixels);
          }}
        />

        {cropLoading && (
          <div className="absolute inset-0 flex items-center justify-center" role="status">
            <span className="miniLoader" />
            <span className="sr-only">Preparing photo…</span>
          </div>
        )}

        <div className="innerCrop absolute bottom-1 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 bg-white/30 backdrop-blur-sm rounded-lg px-3 py-2 shadow">
          <input
            type="range"
            aria-label="Zoom photo"
            min={1}
            max={3}
            step={0.1}
            value={zoom}
            disabled={cropLoading || isProcessing}
            onChange={event => setZoom(Number(event.target.value))}
            className="w-40 accent-blue-500"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setURL(null)}
              className="px-2 py-1 bg-red-600 text-white rounded-lg hover:bg-red-400 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveCrop}
              disabled={cropLoading || !pixelCrop || isProcessing}
              className="px-2 py-1 bg-green-600 text-white rounded-lg hover:bg-green-400 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isProcessing ? "Cropping…" : "Done"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
