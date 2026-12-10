import { useEffect } from "react";

function AdsterraSocialBar() {
  useEffect(() => {
    // Prevent loading the script multiple times
    if (document.getElementById("adsterra-social-bar")) return;

    const script = document.createElement("script");
    script.id = "adsterra-social-bar";
    script.src = "https://bicea.org/14/9fbd10bab8fe4de4e18b6454a0641ade";
    script.async = true;
    script.setAttribute("data-cfasync", "false");
    document.body.appendChild(script);

    return () => {
      // Optional: remove on unmount (usually not needed)
      const existing = document.getElementById("adsterra-social-bar");
      if (existing) existing.remove();
    };
  }, []);

  return null; // This component renders nothing
}

export default AdsterraSocialBar;