import { useEffect, useRef } from "react";

/**
 * Adsterra banner
 * size: "320x50" | "468x60" | "300x250"
 */
function AdsterraBanner({ size = "300x250", className = "" }) {
  const containerRef = useRef(null);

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
  }[size];

  useEffect(() => {
    if (!containerRef.current || !config) return;

    const el = containerRef.current;
    el.innerHTML = "";

    // Adsterra expects global atOptions before the loader script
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

    return () => {
      el.innerHTML = "";
    };
  }, [size, config?.key]);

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
      }}
    >
      <div ref={containerRef} />
    </div>
  );
}

export default AdsterraBanner;