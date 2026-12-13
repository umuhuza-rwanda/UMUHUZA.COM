import { useEffect, useRef, useState } from "react";

/**
 * Adsterra banner
 * size: "320x50" | "468x60" | "300x250" | "728x90"
 * lazy: true = load only when near the viewport (recommended for feed ads)
 */
function AdsterraBanner({ size = "300x250", className = "", lazy = true }) {
  const containerRef = useRef(null);
  const [shouldLoad, setShouldLoad] = useState(!lazy);
  const loadedRef = useRef(false);

  const config = {
    "320x50": {
      key: "3c255b72107b4d0e7e6fc73bbcf315c1",
      height: 50,
      width: 320,
      src: "https://bicea.org/22/3c255b72107b4d0e7e6fc73bbcf315c1",
    },
    "468x60": {
      key: "f0f714204436cf4a8ddecf43b9971b75",
      height: 60,
      width: 468,
      src: "https://bicea.org/22/f0f714204436cf4a8ddecf43b9971b75",
    },
    "300x250": {
      key: "a0780c6f43a7dcbd21960901e10980d4",
      height: 250,
      width: 300,
      src: "https://bicea.org/22/a0780c6f43a7dcbd21960901e10980d4",
    },
    "728x90": {
      key: "REPLACE_WITH_728x90_KEY",
      height: 90,
      width: 728,
      src: "https://bicea.org/22/REPLACE_WITH_728x90_KEY",
    },
  }[size];

  // Lazy load with Intersection Observer
  useEffect(() => {
    if (!lazy || shouldLoad || !containerRef.current) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      {
        rootMargin: "200px 0px", // start loading a bit before it appears
        threshold: 0.01,
      }
    );

    observer.observe(containerRef.current);

    return () => observer.disconnect();
  }, [lazy, shouldLoad]);

  // Inject the ad script only once when ready
  useEffect(() => {
    if (!shouldLoad || !containerRef.current || !config || loadedRef.current) {
      return;
    }

    loadedRef.current = true;
    const el = containerRef.current;
    el.innerHTML = "";

    // Small delay so the top ad gets priority and we avoid racing globals
    const timer = setTimeout(() => {
      window.atOptions = {
        key: config.key,
        format: "iframe",
        height: config.height,
        width: config.width,
        params: {},
      };

      const script = document.createElement("script");
      script.src = config.src;
      script.async = true;
      script.setAttribute("data-cfasync", "false");
      el.appendChild(script);
    }, lazy ? 150 : 0); // top ad (lazy=false) starts immediately

    return () => {
      clearTimeout(timer);
      el.innerHTML = "";
      loadedRef.current = false;
    };
  }, [shouldLoad, config]);

  if (!config) return null;

  return (
    <div
      className={`adsterra-wrap ${className}`}
      style={{
        width: "100%",
        display: "flex",
        justifyContent: "center",
        margin: "12px 0",
        minHeight: config.height,
        background: "transparent",
      }}
    >
      {/* Fixed height placeholder prevents layout jump while loading */}
      <div
        ref={containerRef}
        style={{
          width: config.width,
          height: config.height,
          maxWidth: "100%",
        }}
      />
    </div>
  );
}

export default AdsterraBanner;