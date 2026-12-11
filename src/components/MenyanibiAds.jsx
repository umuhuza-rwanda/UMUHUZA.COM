import { useEffect, useRef } from "react";

const NATIVE_SCRIPT =
  "https://bicea.org/21/72daf2c7c6290eadc832c1e91062ad51";

const SMARTLINK =
  "https://arwf.org/4/40a0a1b681ee146858750ba7b0ea017e";

const BANNER_SCRIPT =
  "https://bicea.org/22/880c1a870444e1abea9f0c8972ae954f";

const NATIVE_CONTAINER_ID = "container-72daf2c7c6290eadc832c1e91062ad51";

export function MenyanibiNativeAd() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // The ad network ONLY looks for this exact ID
    container.id = NATIVE_CONTAINER_ID;

    // Load the script only once for the whole page
    const scriptId = "menyanibi-native-script";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.async = true;
      script.src = NATIVE_SCRIPT;
      script.setAttribute("fetchpriority", "high");
      script.setAttribute("data-cfasync", "false");
      document.body.appendChild(script);
    }

    // Optional: if the script is already loaded, some networks need a small delay
    // or a manual refresh call. Most of these simple scripts do not support it.

    return () => {
      // Do NOT clear the container on every unmount – it kills the ad.
      // Only clear when the whole page is leaving if you really need to.
    };
  }, []);

  return (
    <div className="menyanibi-native-ad">
      <span className="menyanibi-ad-label">Advertisement</span>
      <div ref={containerRef} style={{ minHeight: 50 }} />
    </div>
  );
}

export function Menyanibi728Ad() {
  const containerRef = useRef(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    window.atOptions = {
      key: "880c1a870444e1abea9f0c8972ae954f",
      format: "iframe",
      height: 90,
      width: 728,
      params: {},
    };

    const scriptId = "menyanibi-728-script";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = BANNER_SCRIPT;
      script.async = true;
      script.setAttribute("data-cfasync", "false");
      container.appendChild(script);
    }

    return () => {
      // keep the ad
    };
  }, []);

  return (
    <div className="menyanibi-728-ad">
      <span className="menyanibi-ad-label">Advertisement</span>
      <div ref={containerRef} style={{ minHeight: 90 }} />
    </div>
  );
}

export function MenyanibiSmartlink() {
  return (
    <div className="menyanibi-smartlink">
      <span className="menyanibi-ad-label">Sponsored</span>
      <a
        href={SMARTLINK}
        target="_blank"
        rel="sponsored noopener noreferrer"
        className="menyanibi-smartlink-btn"
      >
        Discover more
      </a>
    </div>
  );
}