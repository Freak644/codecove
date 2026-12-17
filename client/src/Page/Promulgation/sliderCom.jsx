import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { UnivuUserInfo } from "../../lib/basicUserinfo";
import FloationStart from "../DashboardLayout/miniCom/floatingStar";

const SWIPE_DISTANCE = 50;   // px the pointer must travel to count as a swipe
const SWIPE_VELOCITY = 500;  // px/s flick speed that counts as a swipe
const MIN_RATIO = 0.5;       // tallest frame allowed (1:2)
const MAX_RATIO = 2;         // widest frame allowed (2:1)
const FALLBACK_RATIO = 1;    // used until the real image size is known

const getSrc = (item) => (typeof item === "string" ? item : item?.preview);

const optimizeImage = (url) => {
  if (!url || url.startsWith("blob:")) return url;
  return url.replace("/upload/", "/upload/w_1000,c_limit,f_auto,q_auto/");
};

const clampRatio = (r) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, r));

const slideVariants = {
  enter: (dir) => ({ x: dir >= 0 ? "100%" : "-100%", opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (dir) => ({ x: dir >= 0 ? "-100%" : "100%", opacity: 0 }),
};

const navBtn =
  "absolute top-1/2 -translate-y-1/2 z-10 hidden sm:flex h-9 w-9 items-center justify-center rounded-full bg-skin-bg/40 text-skin-text text-lg transition hover:bg-skin-bg/60";

export default function ImageSlider({
  imgArray,
  setArray,
  toggle,
  postInfo,
  fill = false,       // true: fill a parent with a definite height
  maxHeight = "80vh", // cap used in ratio mode
}) {
  const items = imgArray ?? [];
  const count = items.length;

  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState(0);
  const [ratios, setRatios] = useState({}); // src -> width / height
  const { setIndx } = UnivuUserInfo();

  const current = items[index];
  const currentSrc = getSrc(current);
  const ratio = clampRatio(ratios[currentSrc] ?? FALLBACK_RATIO);

  useEffect(() => {
    setIndx(index);
  }, [index]);

  // Keep index valid when images are removed.
  useEffect(() => {
    if (index > count - 1) setIndex(Math.max(0, count - 1));
  }, [count, index]);

  const recordRatio = (src, img) => {
    if (!src || !img?.naturalHeight) return;
    const r = img.naturalWidth / img.naturalHeight;
    setRatios((prev) => (prev[src] === r ? prev : { ...prev, [src]: r }));
  };

  // Read every image's real ratio up front so the frame doesn't jump while swiping.
  useEffect(() => {
    let cancelled = false;
    items.forEach((item) => {
      const src = getSrc(item);
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        if (!cancelled) recordRatio(src, img);
      };
      img.src = optimizeImage(src);
    });
    return () => {
      cancelled = true;
    };
  }, [imgArray]);

  const go = (dir) => {
    const target = index + dir;
    if (target < 0 || target >= count) return;
    setDirection(dir);
    toggle?.(true);
    setIndex(target);
  };

  const removeCurrent = () => {
    if (!setArray || !current) return;
    const src = getSrc(current);
    if (src?.startsWith("blob:")) URL.revokeObjectURL(src);
    setDirection(-1);
    setArray((prev) => prev.filter((_, i) => i !== index));
  };

  const handleDragEnd = (_, { offset, velocity }) => {
    if (Math.abs(offset.y) > Math.abs(offset.x)) return; // vertical scroll wins
    if (offset.x < -SWIPE_DISTANCE || velocity.x < -SWIPE_VELOCITY) go(1);
    else if (offset.x > SWIPE_DISTANCE || velocity.x > SWIPE_VELOCITY) go(-1);
  };

  if (count === 0) return null;

  return (
    <div className={`relative w-full ${fill ? "h-full" : ""}`}>
      <div
        className={`relative w-full overflow-hidden rounded-2xl bg-skin-bg/40 touch-pan-y select-none ${
          fill ? "h-full" : ""
        }`}
        style={fill ? undefined : { aspectRatio: ratio, maxHeight }}
      >
        {/* Blurred backdrop fills the letterbox space for mismatched ratios */}
        {currentSrc && (
          <img
            src={optimizeImage(currentSrc)}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-50 blur-2xl"
          />
        )}

        <AnimatePresence initial={false} custom={direction}>
          <motion.div
            key={index}
            custom={direction}
            variants={slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{
              x: { type: "spring", stiffness: 300, damping: 30 },
              opacity: { duration: 0.15 },
            }}
            drag={count > 1 ? "x" : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            onDragEnd={handleDragEnd}
            className="absolute inset-0 flex items-center justify-center"
          >
            {postInfo && Object.keys(postInfo).length === 3 && (
              <FloationStart
                post_id={postInfo.post_id}
                like={postInfo.isLiked}
                totalLike={postInfo.totalLike}
              />
            )}

            <img
              src={optimizeImage(currentSrc)}
              alt={`Post image ${index + 1}`}
              title={current?.file?.name}
              draggable={false}
              loading={index === 0 ? "eager" : "lazy"}
              decoding="async"
              onLoad={(e) => recordRatio(currentSrc, e.currentTarget)}
              className="h-full w-full object-contain pointer-events-none rounded-2xl"
            />
          </motion.div>
        </AnimatePresence>
      </div>

      {index > 0 && (
        <button
          type="button"
          onClick={() => go(-1)}
          aria-label="Previous image"
          className={`${navBtn} left-2`}
        >
          ⟵
        </button>
      )}

      {index < count - 1 && (
        <button
          type="button"
          onClick={() => go(1)}
          aria-label="Next image"
          className={`${navBtn} right-2`}
        >
          ⟶
        </button>
      )}

      {setArray && (
        <button
          type="button"
          onClick={removeCurrent}
          aria-label="Remove image"
          className="absolute right-2 top-2 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-skin-bg/50 text-lg font-bold text-red-500 transition hover:bg-skin-bg/70"
        >
          ✕
        </button>
      )}

      {count > 1 && (
        <div className="absolute bottom-2 right-3 z-10 rounded-full bg-skin-bg/40 px-2.5 py-1 text-xs text-skin-text backdrop-blur-md">
          {index + 1}/{count}
        </div>
      )}
    </div>
  );
}