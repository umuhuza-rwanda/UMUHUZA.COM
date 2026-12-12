
import { useEffect } from "react";
import { supabase } from "../lib/supabase";

function AdsterraSocialBar() {
  useEffect(() => {
    let mounted = true;
    let scriptLoaded = false;

    const scriptId = "adsterra-social-bar";

    const loadSocialBar = () => {
      if (!mounted || scriptLoaded) return;

      if (document.getElementById(scriptId)) {
        scriptLoaded = true;
        return;
      }

      const script = document.createElement("script");

      script.id = scriptId;
      script.src =
        "https://bicea.org/14/9fbd10bab8fe4de4e18b6454a0641ade";
      script.async = true;
      script.setAttribute("data-cfasync", "false");

      document.body.appendChild(script);

      scriptLoaded = true;

      console.log("UMUHUZA: Social Bar enabled for logged-in user.");
    };

    const removeSocialBar = () => {
      const existing = document.getElementById(scriptId);

      if (existing) {
        existing.remove();
      }

      scriptLoaded = false;

      console.log("UMUHUZA: Social Bar disabled.");
    };

    const initialize = async () => {
      const { data, error } = await supabase.auth.getSession();

      if (!mounted) return;

      if (error) {
        console.error("Social Bar session check failed:", error);
        return;
      }

      if (data?.session?.user) {
        loadSocialBar();
      } else {
        removeSocialBar();
      }
    };

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (session?.user) {
        loadSocialBar();
      } else {
        removeSocialBar();
      }
    });

    initialize();

    return () => {
      mounted = false;
      subscription.unsubscribe();
      removeSocialBar();
    };
  }, []);

  return null;
}

export default AdsterraSocialBar;
