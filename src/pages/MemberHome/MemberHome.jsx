import "./MemberHome.css";
import { useEffect, useMemo, useState, useRef, Fragment } from "react";
import { useNavigate } from "react-router-dom";


import {
  MenyanibiNativeAd,
  Menyanibi728Ad,
} from "../../components/MenyanibiAds";
import umurangaLogo from "../../assets/umuranga.logo/UMURANGA.COM.png";


import AdsterraBanner from "../../components/AdsterraBanner";
// path may be "../components/AdsterraBanner" depending on your folders

import {
  FiHome,
  FiUsers,
  FiExternalLink,
  FiMessageCircle,
  FiBell,
  FiUser,
  FiSearch,
  FiDollarSign,
  FiGlobe,
  FiMail,
  FiCheckCircle,
  FiX,
  FiShare2,
  FiShield,
  FiFileText,
  FiGift,
  FiMenu,
  FiSun,
  FiMoon,
  FiChevronDown,
  FiSettings,
  FiHeart,
  FiBookOpen,

} from "react-icons/fi";

import { supabase } from "../../lib/supabase";
import { checkMyMembershipAccess } from "../../lib/membership";
import MembershipRequiredModal from "../../components/MembershipRequiredModal";
import { useAppPreferences } from "../../context/AppPreferencesContext";

const MATCH_SUGGESTIONS = [
  "Hi 👋",
  "Hey, nice to match with you",
  "How are you today?",
  "Can we meet?",
  "I'd love to know you better",
  "Your profile caught my attention",
];

// =====================================================
// SAVE USER LOCATION ONCE
// =====================================================
const saveUserLocationOnce = async (userId) => {
  if (!userId || !navigator.geolocation) return;

  try {
    // Check if location is already saved
    const { data: profile, error: fetchError } = await supabase
      .from("profiles")
      .select("latitude, longitude")
      .eq("id", userId)
      .maybeSingle();

    if (fetchError) {
      console.error("Error checking location:", fetchError);
      return;
    }

    // Already has location → do nothing
    if (profile?.latitude && profile?.longitude) {
      console.log("Location already saved");
      return;
    }

    // Ask browser for current position
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;

        const { error: updateError } = await supabase
          .from("profiles")
          .update({
            latitude,
            longitude,
          })
          .eq("id", userId);

        if (updateError) {
          console.error("Error saving location:", updateError);
        } else {
          console.log("Location saved successfully:", latitude, longitude);
        }
      },
      (error) => {
        console.warn("User denied location or error:", error.message);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  } catch (err) {
    console.error("Location helper error:", err);
  }
};

// =====================================================
// CALCULATE DISTANCE (Haversine formula)
// =====================================================
const calculateDistanceKm = (lat1, lon1, lat2, lon2) => {
  if (
    lat1 == null ||
    lon1 == null ||
    lat2 == null ||
    lon2 == null ||
    isNaN(lat1) ||
    isNaN(lon1) ||
    isNaN(lat2) ||
    isNaN(lon2)
  ) {
    return null;
  }

  const toRad = (value) => (value * Math.PI) / 180;
  const R = 6371; // Earth radius in km

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return Math.round(distance * 10) / 10; // 1 decimal place
};





function MemberHome() {
  const navigate = useNavigate();

  const {
    language,
    changeLanguage,
    supportedLanguages,
    t,
    theme,
    changeTheme,
  } = useAppPreferences();

  // =====================================================
  // STATE
  // =====================================================

  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  


  const [currentUserProfile, setCurrentUserProfile] =
    useState(null);

  const [allMembers, setAllMembers] = useState([]);

  const [profileLoading, setProfileLoading] =
    useState(true);

    const [cardPhotoIndex, setCardPhotoIndex] = useState({});

  const [loading, setLoading] = useState(true);

  const [activeCategory, setActiveCategory] =
    useState("recommended");
    const [currentPage, setCurrentPage] = useState(1);
const membersPerPage = 9;

  const [likedMembers, setLikedMembers] =
    useState([]);
 
  const [interestedMembers, setInterestedMembers] =
    useState([]);

  const [interests, setInterests] =
    useState([]);

  const [search, setSearch] = useState("");

  const [error, setError] = useState("");
  const [showMembershipModal, setShowMembershipModal] = useState(false);

  const [showCommunityLinks, setShowCommunityLinks] =
    useState(false);
    const [showMatchPopup, setShowMatchPopup] = useState(false);
const [matchedPerson, setMatchedPerson] = useState(null);
const [myPhoto, setMyPhoto] = useState("");
    const whatsappGroupLink =
  "https://chat.whatsapp.com/IAOf4F19GvS9eNhFLByjcz";

const handleWhatsApp = () => {
  window.open(
    whatsappGroupLink,
    "_blank",
    "noopener,noreferrer"
  );
};

  const [showLanguageMenu, setShowLanguageMenu] =
    useState(false);

  const [languageChanging, setLanguageChanging] =
    useState(false);

  const [interestLoading, setInterestLoading] =
    useState(null);

  const [showVerificationBox, setShowVerificationBox] =
    useState(false);

  const [verificationSending, setVerificationSending] =
    useState(false);

  const [verificationMessage, setVerificationMessage] =
    useState("");

  const [notifications, setNotifications] =
    useState([]);


    // =====================================================
// COMMUNITY LINKS
// =====================================================



 

  // =====================================================
  // UNREAD CHAT MESSAGES
  // =====================================================

  const [unreadMessageCount, setUnreadMessageCount] =
    useState(0);

  const [showMenu, setShowMenu] = useState(false);

  const [showThemeMenu, setShowThemeMenu] =
    useState(false);

  // =====================================================
  // REFERRAL
  // =====================================================

  const [referralCode, setReferralCode] =
    useState("");

  const [referralCopied, setReferralCopied] =
    useState(false);

  const [referralLinkCopied, setReferralLinkCopied] =
    useState(false);

  const [showReferralPanel, setShowReferralPanel] =
    useState(false);

  // =====================================================
  // AUTH
  // =====================================================

  useEffect(() => {
    let mounted = true;

    const getSession = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (mounted) {
        setCurrentUser(session?.user ?? null);
        setAuthLoading(false);
      }
    };

    getSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (mounted) {
          setCurrentUser(session?.user ?? null);
          setAuthLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);


  // MATCH POPUP — realtime when someone matches with you
useEffect(() => {
  if (!currentUser?.id) return;

  const channel = supabase
    .channel(`match-notif-${currentUser.id}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${currentUser.id}`,
      },
      async (payload) => {
        const n = payload.new;
        if (!n || n.type !== "match" || !n.related_user_id) return;

        const { data: profile } = await supabase
          .from("profiles")
          .select("id, full_name, profile_photo_url")
          .eq("id", n.related_user_id)
          .maybeSingle();

        if (!profile) return;

        setMatchedPerson({
          id: profile.id,
          name: profile.full_name || "UMUHUZA Member",
          photo: profile.profile_photo_url || "",
        });
        setShowMatchPopup(true);

        await supabase
          .from("notifications")
          .update({ is_read: true })
          .eq("id", n.id);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}, [currentUser?.id]);



const [isDesktop, setIsDesktop] = useState(
  () => window.matchMedia("(min-width: 768px)").matches
);

useEffect(() => {
  const media = window.matchMedia("(min-width: 768px)");

  const updateDevice = () => setIsDesktop(media.matches);

  media.addEventListener("change", updateDevice);

  return () => media.removeEventListener("change", updateDevice);
}, []);

  // =====================================================
  // NOTIFICATIONS
  // =====================================================

useEffect(() => {
  if (!currentUser?.id) {
    setNotifications([]);
    return;
  }

  let active = true;

  const load = async () => {
    try {
      console.log("🔔 Loading notifications for:", currentUser.id);

      const { data, error } = await supabase
        .from("notifications")
        .select("*")
        .eq("user_id", currentUser.id)
        .order("created_at", {
          ascending: false,
        });

      if (!active) return;

      if (error) {
        console.error("❌ Notifications load error:", error);
        setNotifications([]);
        return;
      }

      console.log("🔔 Notifications received:", data);

      setNotifications(data || []);
    } catch (err) {
      console.error("❌ Notifications exception:", err);

      if (active) {
        setNotifications([]);
      }
    }
  };

  load();

const channel = supabase
  .channel(`notifications-${currentUser.id}`)
  .on(
    "postgres_changes",
    {
      event: "*",
      schema: "public",
      table: "notifications",
      filter: `user_id=eq.${currentUser.id}`,
    },
    () => {
      load();
    }
  )
  .subscribe((status) => {
    console.log(
      "🔔 Notification realtime status:",
      status
    );
  });

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}, [currentUser?.id]);


  // =====================================================
  // UNREAD CHAT MESSAGE COUNT
  // =====================================================

useEffect(() => {
  if (!currentUser?.id) return;

  const loadUnseenMatch = async () => {
    const { data } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", currentUser.id)
      .eq("type", "match")
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(1);

    const n = data?.[0];
    if (!n?.related_user_id) return;

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, full_name, profile_photo_url")
      .eq("id", n.related_user_id)
      .maybeSingle();

    if (!profile) return;

    setMatchedPerson({
      id: profile.id,
      name: profile.full_name || "UMUHUZA Member",
      photo: profile.profile_photo_url || "",
    });
    setShowMatchPopup(true);

    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("id", n.id);
  };

  loadUnseenMatch();
}, [currentUser?.id]);

// =====================================================
// UNREAD CHAT MESSAGE COUNT
// =====================================================

useEffect(() => {
  if (!currentUser?.id) {
    setUnreadMessageCount(0);
    return;
  }

  let active = true;

  const loadUnreadMessageCount = async () => {
    try {
      const { count, error } = await supabase
        .from("messages")
        .select("id", {
          count: "exact",
          head: true,
        })
        .neq("sender_id", currentUser.id)
        .eq("is_read", false);

      if (!active) return;

      if (error) {
        console.error(
          "Unread messages count error:",
          error
        );

        setUnreadMessageCount(0);
        return;
      }

      setUnreadMessageCount(count || 0);
    } catch (err) {
      console.error(
        "Unable to load unread message count:",
        err
      );

      if (active) {
        setUnreadMessageCount(0);
      }
    }
  };

  // Load immediately
  loadUnreadMessageCount();

  // Listen for new messages / messages being marked read
  const channel = supabase
    .channel(`member-home-unread-messages-${currentUser.id}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "messages",
      },
      () => {
        loadUnreadMessageCount();
      }
    )
    .subscribe((status) => {
      console.log(
        "💬 MemberHome message badge listener:",
        status
      );
    });

  return () => {
    active = false;
    supabase.removeChannel(channel);
  };
}, [currentUser?.id]);

const unreadNotifications =
  notifications.filter(
    (notification) =>
      notification.is_read === false
  );

const unreadNotificationCount =
  unreadNotifications.length;

    const pendingInterestsCount = interests.filter(
  (interest) => interest.status === "pending"
).length;



  // =====================================================
  // CURRENT USER PROFILE
  // =====================================================

  useEffect(() => {
    if (!currentUser) {
      setCurrentUserProfile(null);
      setProfileLoading(false);
      return;
    }


    let active = true;

    setProfileLoading(true);

    const load = async () => {
      const {
        data,
        error,
      } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", currentUser.id)
        .maybeSingle();

      if (!active) return;

      if (error) {
        console.error(error);

        setError(
          "Unable to load your profile."
        );

        setProfileLoading(false);
        return;
      }

      setCurrentUserProfile(
        data
          ? {
              id: currentUser.id,
              ...data,
            }
          : null
      );

      setProfileLoading(false);
    };

    load();

    const channel = supabase
      .channel(
        `profile-${currentUser.id}`
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${currentUser.id}`,
        },
        () => load()
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [currentUser]);

  // =====================================================
// SAVE LOCATION ONCE   ← put it here (separate)
// =====================================================
useEffect(() => {
  if (currentUser?.id) {
    saveUserLocationOnce(currentUser.id);
  }
}, [currentUser?.id]);

  // =====================================================
  // REFERRAL
  // =====================================================

  useEffect(() => {
    if (
      !currentUser ||
      !currentUserProfile
    ) {
      return;
    }

    if (
      currentUserProfile.referralCode
    ) {
      setReferralCode(
        currentUserProfile.referralCode
      );

      return;
    }

    const create = async () => {
      const code =
        `KUNDWA-${currentUser.id
          .slice(0, 6)
          .toUpperCase()}`;

      await supabase
        .from("profiles")
        .update({
          referralCode: code,
        })
        .eq(
          "id",
          currentUser.id
        );

      setReferralCode(code);
    };

    create();
  }, [
    currentUser,
    currentUserProfile,
  ]);

  // =====================================================
  // MEMBER AGE
  // =====================================================

  const calculateMemberAge = (
    dateOfBirth
  ) => {
    if (!dateOfBirth) {
      return null;
    }

    try {
      const today = new Date();

      const birthDate =
        new Date(
          `${dateOfBirth}T00:00:00`
        );

      if (
        Number.isNaN(
          birthDate.getTime()
        )
      ) {
        return null;
      }

      let age =
        today.getFullYear() -
        birthDate.getFullYear();

      const monthDifference =
        today.getMonth() -
        birthDate.getMonth();

      if (
        monthDifference < 0 ||
        (
          monthDifference === 0 &&
          today.getDate() <
            birthDate.getDate()
        )
      ) {
        age--;
      }

      return age >= 0
        ? age
        : null;
    } catch {
      return null;
    }
  };

  // =====================================================
  // NORMALIZE MEMBER PROFILE
  // =====================================================
  //
  // IMPORTANT:
  // This keeps the existing member-card design.
  //
  // Supabase profile columns are converted into the
  // names already expected by the MemberHome UI.
  //
  // Main profile fields:
  //
  // full_name
  // username
  // date_of_birth
  // profile_photo_url
  //
  // =====================================================

  const normalizeMemberProfile = (member) => {
  const firstName =
    member.firstName ??
    member.first_name ??
    member.firstname ??
    "";

  const lastName =
    member.lastName ??
    member.last_name ??
    member.lastname ??
    "";

  const dateOfBirth =
    member.dateOfBirth ??
    member.date_of_birth ??
    member.birthDate ??
    member.birth_date ??
    "";

  const calculatedAge =
    member.age ??
    calculateMemberAge(dateOfBirth);

  const profilePhotoUrl =
    member.profile_photo_url ??
    member.profilePhoto ??
    member.profile_photo ??
    member.photoURL ??
    member.photo_url ??
    member.avatar ??
    member.image ??
    "";

  // Thumb for cards (fallback to main if no thumb yet)
  const profilePhotoThumbUrl =
    member.profile_photo_thumb_url ??
    profilePhotoUrl;



    // after you have currentUser


  const lookingForGender =
    member.lookingForGender ??
    member.looking_for_gender ??
    member.lookingFor ??
    member.looking_for ??
    "";

  const livingCountry =
    member.livingCountry ??
    member.living_country ??
    member.currentCountry ??
    member.current_country ??
    member.country ??
    "";

  const city =
    member.city ??
    member.location ??
    "";

      // ==============================
  // MEMBER NAME
  // ==============================

  const fullName =
    member.full_name ??
    member.username ??
    [firstName, lastName]
      .filter(Boolean)
      .join(" ");

  const verified =
    member.verified ??
    member.isVerified ??
    member.is_verified ??
    member.emailVerified ??
    member.email_verified ??
    false;

  const online =
    member.online ??
    false;

  const createdAt =
    member.createdAt ??
    member.created_at ??
    null;

  return {
    ...member,

    // ID
    id: member.id,

    // Names
    full_name: fullName,

    username:
      member.username ?? "",

    firstName,

    lastName,

    name:
      fullName ||
      "UMUHUZA Member",

    // Personal information
    dateOfBirth,

    age:
      calculatedAge,

    gender:
      member.gender ??
      "",

    // Profile photo — MAIN (full profile / match popup)
    profile_photo_url: profilePhotoUrl,

    // Profile photo — THUMB (member cards)
    profile_photo_thumb_url: profilePhotoThumbUrl,

    profilePhoto: profilePhotoThumbUrl,

    // Location
    city,

    country:
      member.country ??
      "",

    livingCountry,

    // Preferences
    lookingForGender,

    // Status
    verified,

    online,

    // Dates
    createdAt,
  };
};
  // =====================================================
  // LOAD MEMBERS
  // =====================================================

  useEffect(() => {
    if (!currentUser) {
      setAllMembers([]);
      setLoading(false);
      return;
    }

    let active = true;

    setLoading(true);
    setError("");
const load = async () => {
  const {
    data,
    error,
  } = await supabase
    .from("profiles")
    .select("*")
    .eq("profile_completed", true);   // only completed profiles

  if (!active) return;

  if (error) {
    console.error("Supabase members error:", error);
    setError("Unable to load members.");
    setAllMembers([]);
    setLoading(false);
    return;
  }

  const normalizedMembers = (data || [])
    .map(normalizeMemberProfile)
    .filter((member) => member.id !== currentUser.id);

  console.log("UMUHUZA members loaded:", normalizedMembers);

  setAllMembers(normalizedMembers);
  setLoading(false);
};

    load();

    const channel =
      supabase
        .channel("all-members")
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "profiles",
          },
          () => {
            load();
          }
        )
        .subscribe();

    return () => {
      active = false;

      supabase.removeChannel(
        channel
      );
    };
  }, [currentUser]);

// =====================================================
// LOAD MY LIKES FROM SUPABASE
// =====================================================

useEffect(() => {
  if (!currentUser?.id) {
    setLikedMembers([]);
    return;
  }

  let active = true;

  const loadMyLikes = async () => {
    try {
      console.log(
        "❤️ Loading saved likes for:",
        currentUser.id
      );

      const {
        data,
        error,
      } = await supabase
        .from("likes")
        .select("likedId")
        .eq(
          "likerId",
          currentUser.id
        );

      if (!active) {
        return;
      }

      if (error) {
        console.error(
          "❌ Error loading saved likes:",
          error
        );

        // Do NOT silently pretend there are no likes.
        setError(
          error.message ||
          "Unable to load your saved likes."
        );

        setLikedMembers([]);

        return;
      }

      const savedLikedIds =
        (data || [])
          .map(
            (like) =>
              like.likedId
          )
          .filter(Boolean);

      console.log(
        "❤️ Saved likes loaded:",
        savedLikedIds
      );

      setLikedMembers(
        savedLikedIds
      );

    } catch (loadError) {

      console.error(
        "❌ Unexpected likes loading error:",
        loadError
      );

      if (active) {
        setLikedMembers([]);

        setError(
          loadError?.message ||
          "Unable to load your saved likes."
        );
      }
    }
  };

  // Load immediately when the user logs in
  loadMyLikes();


  // ===================================================
  // REALTIME LIKES
  // ===================================================

  const channel =
    supabase
      .channel(
        `my-likes-${currentUser.id}`
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "likes",
          filter:
            `likerId=eq.${currentUser.id}`,
        },
        () => {
          loadMyLikes();
        }
      )
      .subscribe();


  return () => {
    active = false;

    supabase.removeChannel(
      channel
    );
  };

}, [currentUser?.id]);
  // =====================================================
  // INTERESTS
  // =====================================================

  useEffect(() => {
    if (!currentUser) {
      setInterests([]);
      setInterestedMembers([]);
      return;
    }

    let active = true;

    const load = async () => {
      const {
        data,
        error,
      } = await supabase
        .from("interests")
        .select("*")
        .eq(
          "senderId",
          currentUser.id
        );

      if (!active) return;

      if (error) {
        console.error(
          "Interests error:",
          error
        );

        return;
      }

      const records =
        data || [];

      setInterests(
        records
      );

      setInterestedMembers(
        records
          .map(
            (interest) =>
              interest.receiverId
          )
          .filter(Boolean)
      );
    };

    load();

    const channel =
      supabase
        .channel(
          `interests-${currentUser.id}`
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "interests",
            filter: `senderId=eq.${currentUser.id}`,
          },
          () => load()
        )
        .subscribe();

    return () => {
      active = false;

      supabase.removeChannel(
        channel
      );
    };
  }, [currentUser]);


  const getMemberPhotos = (member) => {
  let list = [];

  if (Array.isArray(member?.profile_photos)) {
    list = member.profile_photos.filter(Boolean);
  } else if (typeof member?.profile_photos === "string") {
    try {
      const parsed = JSON.parse(member.profile_photos);
      if (Array.isArray(parsed)) list = parsed.filter(Boolean);
    } catch {
      // ignore
    }
  }

  const main =
    member?.profile_photo_thumb_url ||
    member?.profile_photo_url ||
    member?.profilePhoto ||
    member?.photo ||
    "";

  if (list.length > 0) return list;
  if (main) return [main];
  return [];
};

const goCardPrev = (memberId, total) => {
  if (total <= 1) return;
  setCardPhotoIndex((prev) => {
    const current = prev[memberId] || 0;
    return {
      ...prev,
      [memberId]: current === 0 ? total - 1 : current - 1,
    };
  });
};

const goCardNext = (memberId, total) => {
  if (total <= 1) return;
  setCardPhotoIndex((prev) => {
    const current = prev[memberId] || 0;
    return {
      ...prev,
      [memberId]: current === total - 1 ? 0 : current + 1,
    };
  });
};

  // =====================================================
  // HELPERS
  // =====================================================



  const normalize = (
    value
  ) =>
    value == null
      ? ""
      : String(value)
          .trim()
          .toLowerCase();

  const isRwanda = (
    value
  ) =>
    [
      "rwanda",
      "rw",
      "republic of rwanda",
    ].includes(
      normalize(value)
    );

  const isBurundi = (
    value
  ) =>
    [
      "burundi",
      "bi",
      "republic of burundi",
    ].includes(
      normalize(value)
    );

  const isRwandaOrBurundi = (
    value
  ) =>
    isRwanda(value) ||
    isBurundi(value);

  const isDiasporaMember = (
    member
  ) => {
    if (!member) {
      return false;
    }

    const living =
      member.country ||
      member.currentCountry ||
      member.residenceCountry ||
      "";

    const nationality =
      member.nationality ||
      member.countryOfOrigin ||
      member.originCountry ||
      member.homeCountry ||
      "";

    if (
      isRwandaOrBurundi(
        nationality
      ) &&
      living &&
      !isRwandaOrBurundi(
        living
      )
    ) {
      return true;
    }

    if (
      !nationality &&
      living &&
      !isRwandaOrBurundi(
        living
      )
    ) {
      return true;
    }

    return false;
  };

  const getInterestForMember = (
    id
  ) =>
    interests.find(
      (interest) =>
        interest.receiverId ===
        id
    ) || null;

  const matchesGenderPreference = (
    member
  ) => {
    if (!currentUserProfile) {
      return true;
    }

    const pref =
      normalize(
        currentUserProfile.lookingForGender
      );

    const gender =
      normalize(
        member?.gender
      );

    if (
      !pref ||
      [
        "both",
        "all",
        "men-and-women",
        "men and women",
        "male and female",
      ].includes(pref)
    ) {
      return true;
    }

    if (
      [
        "male",
        "men",
        "man",
      ].includes(pref)
    ) {
      return (
        gender === "male" ||
        gender === "men"
      );
    }

    if (
      [
        "female",
        "women",
        "woman",
      ].includes(pref)
    ) {
      return (
        gender === "female" ||
        gender === "women"
      );
    }

    return true;
  };

  const getLocationScore = (
    member
  ) => {
    if (!currentUserProfile) {
      return 0;
    }

    let score = 0;

    if (
      normalize(
        currentUserProfile.country
      ) ===
      normalize(
        member?.country
      )
    ) {
      score += 30;
    }

    if (
      normalize(
        currentUserProfile.city
      ) ===
      normalize(
        member?.city
      )
    ) {
      score += 50;
    }

    return score;
  };

  const getRecommendationScore = (
    member
  ) => {
    let score =
      getLocationScore(
        member
      );

    if (
      member?.verified
    ) {
      score += 10;
    }

    if (
      member?.online
    ) {
      score += 5;
    }

    if (
      member?.newMember
    ) {
      score += 5;
    }

    return score;
  };

  // =====================================================
// DISTRICT / CITY COORDINATES (approx center points)
// =====================================================
const LOCATION_COORDINATES = {
  // Rwanda districts
  gasabo: { lat: -1.8855, lng: 30.1305 },
  kicukiro: { lat: -1.9780, lng: 30.1280 },
  nyarugenge: { lat: -1.9706, lng: 30.0588 },
  bugesera: { lat: -2.2000, lng: 30.1500 },
  gatsibo: { lat: -1.6000, lng: 30.4500 },
  kayonza: { lat: -1.9000, lng: 30.6500 },
  kirehe: { lat: -2.2500, lng: 30.6500 },
  ngoma: { lat: -2.1500, lng: 30.5500 },
  nyagatare: { lat: -1.3000, lng: 30.3000 },
  rwamagana: { lat: -1.9500, lng: 30.4500 },
  gisagara: { lat: -2.5500, lng: 29.8500 },
  huye: { lat: -2.5967, lng: 29.7394 },
  kamonyi: { lat: -1.9500, lng: 29.9000 },
  muhanga: { lat: -2.0800, lng: 29.7500 },
  nyamagabe: { lat: -2.4000, lng: 29.4500 },
  nyanza: { lat: -2.3500, lng: 29.7500 },
  nyaruguru: { lat: -2.7000, lng: 29.4500 },
  ruhango: { lat: -2.2000, lng: 29.8000 },
  karongi: { lat: -2.1500, lng: 29.3500 },
  ngororero: { lat: -1.8500, lng: 29.5500 },
  nyabihu: { lat: -1.6500, lng: 29.5000 },
  nyamasheke: { lat: -2.3500, lng: 29.1500 },
  rubavu: { lat: -1.6750, lng: 29.2500 },
  rusizi: { lat: -2.5000, lng: 28.9000 },
  rutsiro: { lat: -1.9500, lng: 29.3500 },
  burera: { lat: -1.4500, lng: 29.7500 },
  gakenke: { lat: -1.7000, lng: 29.8000 },
  gicumbi: { lat: -1.5800, lng: 30.1000 },
  musanze: { lat: -1.5000, lng: 29.6000 },
  rulindo: { lat: -1.7500, lng: 30.0000 },

  // Burundi (main)
  "bujumbura mairie": { lat: -3.3614, lng: 29.3599 },
  "bujumbura rural": { lat: -3.4000, lng: 29.4000 },
  gitega: { lat: -3.4264, lng: 29.9306 },
  ngozi: { lat: -2.9075, lng: 29.8250 },
  kayanza: { lat: -2.9210, lng: 29.6250 },
  muyinga: { lat: -2.8440, lng: 30.3500 },
  kirundo: { lat: -2.5840, lng: 30.1000 },
  rumonge: { lat: -3.9736, lng: 29.4386 },
  makamba: { lat: -4.1340, lng: 29.8200 },
  rutana: { lat: -3.9280, lng: 30.0000 },
  ruyigi: { lat: -3.4760, lng: 30.2500 },
  cankuzo: { lat: -3.2200, lng: 30.5500 },
  karuzi: { lat: -3.1000, lng: 30.1500 },
  muramvya: { lat: -3.2680, lng: 29.7000 },
  mwaro: { lat: -3.5000, lng: 29.7000 },
  bubanza: { lat: -3.0830, lng: 29.4000 },
  cibitoke: { lat: -2.8880, lng: 29.1500 },
  bururi: { lat: -3.9500, lng: 29.6000 },
};

// Get coordinates from city/district name
const getCoordsFromLocation = (city) => {
  if (!city) return null;

  const key = String(city).trim().toLowerCase();
  return LOCATION_COORDINATES[key] || null;
};

  // =====================================================
// FORCE PROFILE COMPLETION
// =====================================================
useEffect(() => {
  if (!currentUser || profileLoading) return;

  // If profile is not completed → send them back to Profile Setup
  if (
    currentUserProfile &&
    currentUserProfile.profile_completed !== true
  ) {
    console.log("Profile not completed → redirecting to Profile Setup");
    navigate("/profile-setup", { replace: true });
  }
}, [currentUser, currentUserProfile, profileLoading, navigate]);

  // =====================================================
// CHECK IF USER CAN START CHAT WITH A NEW PERSON
// =====================================================
const getOrCreateConversation = async (person) => {
  if (!currentUser || !person?.id) return null;

  try {
    // 1. Check if conversation already exists (A → B)
    const { data: existing1 } = await supabase
      .from("conversations")
      .select("*")
      .eq("participant_one", currentUser.id)
      .eq("participant_two", person.id)
      .maybeSingle();

    if (existing1) return existing1;

    // 2. Check if conversation already exists (B → A)
    const { data: existing2 } = await supabase
      .from("conversations")
      .select("*")
      .eq("participant_one", person.id)
      .eq("participant_two", currentUser.id)
      .maybeSingle();

    if (existing2) return existing2;

    // 3. No conversation exists → CREATE a new one
    const { data: newConversation, error: createError } = await supabase
      .from("conversations")
      .insert({
        participant_one: currentUser.id,
        participant_two: person.id,
        chat_started_by: currentUser.id, // important
      })
      .select()
      .single();

    if (createError) throw createError;

    // =====================================================
    // 4. INCREASE chat_limit_used (only for new conversation)
    // =====================================================
    await increaseChatLimitUsed();

    return newConversation;
  } catch (err) {
    console.error("Conversation error:", err);
    setError("Unable to open this chat.");
    return null;
  }
};

  // =====================================================
  // SMART MEMBERS
  // =====================================================

  const smartMembers =
    useMemo(() => {
      if (!currentUserProfile) {
        return [];
      }

      return allMembers
        .filter(
          matchesGenderPreference
        )
        .map(
          (member) => ({
            ...member,
            recommendationScore:
              getRecommendationScore(
                member
              ),
          })
        )
        .sort(
          (a, b) =>
            b.recommendationScore -
            a.recommendationScore
        );
    }, [
      allMembers,
      currentUserProfile,
    ]);

    const filteredMembers = useMemo(() => {
  let result = [...smartMembers];

  // ===== MALE =====
  if (activeCategory === "male") {
    result = result.filter((member) => {
      const g = normalize(member.gender);
      return g === "male" || g === "man" || g === "m";
    });
  }

  // ===== FEMALE =====
  if (activeCategory === "female") {
    result = result.filter((member) => {
      const g = normalize(member.gender);
      return g === "female" || g === "woman" || g === "f";
    });
  }

  // ===== ONLINE =====
  if (activeCategory === "online") {
    result = result.filter((member) => member.online);
  }

  // ===== NEW =====
  if (activeCategory === "new") {
    result = result.filter((member) => member.newMember);
  }

  // ===== VERIFIED =====
  if (activeCategory === "verified") {
    result = result.filter((member) => member.verified);
  }

  // ===== DIASPORA =====
  if (activeCategory === "diaspora") {
    result = result.filter(isDiasporaMember);
  }

  // ===== NEARBY =====
  if (activeCategory === "nearby" && currentUserProfile) {
    result = result
      .filter(
        (member) =>
          normalize(member.country) ===
            normalize(currentUserProfile.country) ||
          normalize(member.city) ===
            normalize(currentUserProfile.city)
      )
      .sort((a, b) => getLocationScore(b) - getLocationScore(a));
  }

  // ===== SEARCH =====
  if (search.trim()) {
    const s = normalize(search);

    result = result.filter((member) => {
      const name = normalize(
        member.name || member.full_name || member.username
      );
      const city = normalize(member.city);
      const country = normalize(member.country);

      return (
        name.includes(s) ||
        city.includes(s) ||
        country.includes(s)
      );
    });
  }

  return result;
}, [smartMembers, activeCategory, search, currentUserProfile]);

    // ===================== REFRESHABLE MEMBER ROTATION =====================

// Number of people displayed at one time.
// Change this number if you want more or fewer cards.
const MEMBERS_PER_REFRESH = 9;

// Proper Fisher-Yates shuffle
const shuffleMembers = (members) => {
  const shuffled = [...members];

  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [shuffled[i], shuffled[j]] = [
      shuffled[j],
      shuffled[i],
    ];
  }

  return shuffled;
};


// Keep track of members already shown to this user.
// This survives a normal page refresh.
const getSeenMemberIds = () => {
  if (!currentUser?.id) return [];

  try {
    const saved = localStorage.getItem(
      `umuhuza_seen_members_${currentUser.id}`
    );

    return saved ? JSON.parse(saved) : [];
  } catch {
    return [];
  }
};


const saveSeenMemberIds = (ids) => {
  if (!currentUser?.id) return;

  try {
    localStorage.setItem(
      `umuhuza_seen_members_${currentUser.id}`,
      JSON.stringify(ids)
    );
  } catch {
    // Ignore localStorage errors
  }
};

// Select members for display (pagination will handle showing 9 at a time)
const refreshableMembers = useMemo(() => {
  if (!currentUser?.id || filteredMembers.length === 0) {
    return [];
  }

  let seenIds = getSeenMemberIds();

  // People who haven't appeared recently
  let unseenMembers = filteredMembers.filter(
    (member) => !seenIds.includes(member.id)
  );

  // If we have already seen everybody, start a new rotation
  if (unseenMembers.length === 0) {
    seenIds = [];
    unseenMembers = [...filteredMembers];
    saveSeenMemberIds([]);
  }

  // Shuffle the fresh people
  const shuffled = shuffleMembers(unseenMembers);

  // IMPORTANT: Do NOT slice here.
  // Let pagination show 9 members at a time.
  const selected = shuffled;   // ← changed (removed the slice)

  // Remember these people (optional – you can keep or remove this)
  const newSeenIds = [
    ...seenIds,
    ...selected.map((member) => member.id),
  ];
  saveSeenMemberIds(newSeenIds);

  return selected;
}, [filteredMembers, currentUser]);
// =====================================================
// PAGINATION
// =====================================================
const totalPages = Math.ceil(refreshableMembers.length / membersPerPage) || 1;
const startIndex = (currentPage - 1) * membersPerPage;
const currentMembers = refreshableMembers.slice(startIndex, startIndex + membersPerPage);
console.log("Total members:", refreshableMembers.length);
console.log("Current page members:", currentMembers.length);
console.log("Total pages:", totalPages);

useEffect(() => {
  setCurrentPage(1);
}, [activeCategory, search]);

// =====================================================
// LIKE / UNLIKE MEMBER
// =====================================================
// =====================================================
// LIKE / UNLIKE MEMBER
// =====================================================
const handleLike = async (member) => {
  if (!currentUser || !member?.id) {
    console.error("Cannot like: missing user or member.");
    return;
  }

  const memberId = member.id;
  const alreadyLiked = likedMembers.includes(memberId);

  setError("");

  try {
    // ===================== UNLIKE =====================
    if (alreadyLiked) {
      const { error: deleteError } = await supabase
        .from("likes")
        .delete()
        .eq("likerId", currentUser.id)
        .eq("likedId", memberId);

      if (deleteError) throw deleteError;

      setLikedMembers((prev) => prev.filter((id) => id !== memberId));
      return;
    }

    // ===================== MEMBERSHIP CHECK =====================
    const membershipAllowed = await checkMyMembershipAccess();

    if (!membershipAllowed) {
      setShowMembershipModal(true);
      return;
    }

    // ===================== LIKE =====================
    const { error: likeError } = await supabase
      .from("likes")
      .insert({
        likerId: currentUser.id,
        likedId: memberId,
        createdAt: new Date().toISOString(),
      });

    if (likeError) {
      // Already liked
      if (likeError.code === "23505") {
        setLikedMembers((prev) =>
          prev.includes(memberId) ? prev : [...prev, memberId]
        );
        return;
      }
      throw likeError;
    }

    // ========== ⭐ PUT MATCH CHECK HERE ==========
  const { data: theyLikedMe } = await supabase
    .from("likes")
    .select("id")
    .eq("likerId", memberId)        // they liked
    .eq("likedId", currentUser.id)  // me
    .maybeSingle();

  if (theyLikedMe) {
    setMatchedPerson({
      id: member.id,
      name:
        member.full_name ||
        member.name ||
        [member.firstName, member.lastName].filter(Boolean).join(" ") ||
        "UMUHUZA Member",
      photo:
        member.profile_photo_url ||
        member.profilePhoto ||
        member.photo ||
        "",
    });
    setShowMatchPopup(true);

    const { error: matchNotifError } = await supabase
    .from("notifications")
    .insert({
      user_id: memberId,
      type: "match",
      title: "It's a Match! \u2764\uFE0F",
      message: "You have a new match",
      related_user_id: currentUser.id,
      is_read: false,
    });

  if (matchNotifError) {
    console.error("Match notification error:", matchNotifError);
  
}
  }

    // Update UI immediately
    setLikedMembers((prev) =>
      prev.includes(memberId) ? prev : [...prev, memberId]
    );





    // ===================== SENDER INFORMATION =====================
    const senderName =
      currentUserProfile?.full_name ||
      currentUserProfile?.firstName ||
      currentUserProfile?.name ||
      currentUser.user_metadata?.full_name ||
      "UMUHUZA Member";





// ===================== CREATE NOTIFICATION =====================

const { data: notificationData, error: notificationError } =
  await supabase
    .from("notifications")
    .insert({
      user_id: memberId,
      type: "like",
      title: "Someone liked you \u2764\uFE0F",
      message: `${senderName} liked your profile.`,
      related_user_id: currentUser.id,
      is_read: false,
      created_at: new Date().toISOString(),
    })
    .select()
    .single();

if (notificationError) {
  console.error(
    "Like notification error:",
    notificationError
  );
}

if (notificationError) {
  console.error("Like notification error:", notificationError.message, notificationError);
}

  } catch (err) {
    console.error("Like error:", err);
    setError(err?.message || "Unable to like this member.");
  }
};


// =====================================================
// SEND INTEREST
// =====================================================
const handleInterest = async (member) => {
  if (!currentUser) {
    navigate("/login");
    return;
  }

  if (!member?.id) {
    console.error("No member ID found.");
    return;
  }

  // Already sent?
  if (getInterestForMember(member.id)) {
    return;
  }

  setInterestLoading(member.id);
  setError("");

  try {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      setError("Please log in again.");
      return;
    }

    // Optional: require email verification
    if (!user.email_confirmed_at) {
      setShowVerificationBox(true);
      return;
    }

    
    // ===================== MEMBERSHIP CHECK =====================
    const membershipAllowed = await checkMyMembershipAccess();

    if (!membershipAllowed) {
      setShowMembershipModal(true);
      return;
    }

    const senderName =
      currentUserProfile?.full_name ||
      currentUserProfile?.firstName ||
      currentUserProfile?.name ||
      user.user_metadata?.full_name ||
      "UMUHUZA Member";

    const senderPhoto =
      currentUserProfile?.profile_photo_url ||
      currentUserProfile?.profilePhoto ||
      "";

    const receiverName =
      member.full_name ||
      member.firstName ||
      member.name ||
      "UMUHUZA Member";

    const receiverPhoto =
      member.profile_photo_url ||
      member.profilePhoto ||
      "";




// ===================== INSERT INTEREST =====================
const { data: interest, error: interestError } = await supabase
  .from("interests")
  .insert({
    senderId: user.id,
    receiverId: member.id,
    senderName,
    receiverName,
    senderPhoto,
    receiverPhoto,
    status: "pending",
    createdAt: new Date().toISOString(),
  })
  .select("*")
  .single();

if (interestError) {
  console.error("Interest insert error:", interestError);
  setError(interestError.message || "Unable to send interest.");
  return;
}

// ===================== CREATE NOTIFICATION =====================
const { data: notificationData, error: notificationError } = await supabase
  .from("notifications")
  .insert({
    user_id: member.id,
    type: "interest",
    title: "New Interest 💕",
    message: `${senderName} sent you an interest.`,
    related_user_id: user.id,
    is_read: false,
    created_at: new Date().toISOString(),
  })
  .select()
  .single();

console.log("🔔 INTEREST NOTIFICATION RESULT:", {
  notificationData,
  notificationError,
});

if (notificationError) {
  console.error("Interest notification error:", notificationError);
}

// ===================== UPDATE UI =====================
setInterests((prev) => [...prev, interest]);
setInterestedMembers((prev) => [...prev, member.id]);

console.log("Interest sent successfully to", receiverName);






  } catch (err) {
    console.error("Send Interest error:", err);
    setError(err?.message || "Unable to send interest. Please try again.");
  } finally {
    setInterestLoading(null);
  }
};
  // =====================================================
  // LOADING
  // =====================================================

  if (
    authLoading ||
    loading ||
    profileLoading
  ) {
    return (
      <div className="member-loading-page">
        <div className="member-loading-card">

          <div className="member-loading-icon">
            {"\u2764\uFE0F"}
          </div>

          <h2>
            Finding Your Connections...
          </h2>

          <p>
            UMUHUZA is finding people
            who may be a good match
            for you.
          </p>

        </div>
      </div>
    );
  }

  // =====================================================
  // NOT LOGGED IN
  // =====================================================

  if (!currentUser) {
    return (
      <div className="member-loading-page">

        <div className="member-loading-card">

          <div className="member-loading-icon">
            {"\u2764\uFE0F"}
          </div>

          <h2>
            Please log in
          </h2>

          <p>
            You need to be logged in
            to discover members.
          </p>

          <button
            className="auth-primary-btn"
            onClick={() =>
              navigate(
                "/login"
              )
            }
          >
            Go to Login
          </button>

        </div>

      </div>
    );
  }

  // =====================================================
  // START CHAT
  // =====================================================
// =====================================================
// START CHAT
// =====================================================

const handleStartChat = (member) => {
  try {
    // -------------------------------------------------
    // USER MUST BE LOGGED IN
    // -------------------------------------------------
    if (!currentUser) {
      navigate("/login");
      return;
    }

    // -------------------------------------------------
    // CHECK MEMBER
    // -------------------------------------------------
    if (!member) {
      setError("Unable to open this member's chat.");
      return;
    }

    // -------------------------------------------------
    // GET MEMBER ID
    // -------------------------------------------------
    const memberId =
      member.id ||
      member.uid ||
      member.userId;

    if (!memberId) {
      console.error(
        "START CHAT: member has no ID",
        member
      );

      setError(
        "Unable to identify this member."
      );

      return;
    }

    // -------------------------------------------------
    // DON'T CHAT WITH YOURSELF
    // -------------------------------------------------
    if (
      String(memberId) ===
      String(currentUser.id)
    ) {
      setError(
        "You cannot start a chat with yourself."
      );

      return;
    }

    // -------------------------------------------------
    // CLEAR OLD ERROR
    // -------------------------------------------------
    setError("");

    // -------------------------------------------------
    // DEBUG
    // -------------------------------------------------
    console.log(
      "💬 START CHAT",
      {
        memberId,
        memberName:
          member.full_name ||
          member.name ||
          member.username ||
          "Unknown member",
      }
    );

    // -------------------------------------------------
    // OPEN CHAT
    // -------------------------------------------------
    navigate("/chat", {
      state: {
        selectedUserId: memberId,
        member: member,
      },
    });



  } catch (chatError) {
    console.error(
      "START CHAT ERROR:",
      chatError
    );

    setError(
      chatError?.message ||
      "Unable to start chat. Please try again."
    );
  }
};

  // =====================================================
  // MAIN UI
  // =====================================================

  return (
    <div className="member-page">

      {/* =================================================
          TOP HEADER
      ================================================= */}

      <header
        className="member-navbar"
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "10px 16px",
          background: "#f8f1e9",
          position: "sticky",
          top: 0,
          zIndex: 200,
          width: "100%",
        }}
      >

        {/* =================================================
            LOGO
        ================================================= */}

        <div
          className="member-logo"
          onClick={() =>
            navigate("/")
          }
          style={{
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
  {/* Logo on the right */}
  <div className="likes-logo">
    <img
      src={umurangaLogo}
      alt="UMUHUZA"
      style={{ height: 43, objectFit: "contain" }}
    />
  </div>
        </div>

        {/* =================================================
            DESKTOP NAV LINKS
        ================================================= */}

{/* ===== DESKTOP NAV LINKS (same as mobile) ===== */}
<div className="desktop-nav-links">

  {/* Messages */}
  <button type="button" onClick={() => navigate("/chat")}>
    <FiMessageCircle size={18} />
    {t("nav.messages") || "Messages"}
    {unreadMessageCount > 0 && (
      <span className="desktop-nav-badge">
        {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
      </span>
    )}
  </button>

  {/* Dating */}
  <button type="button" onClick={() => navigate("/dating")}>
    <FiHeart size={18} />
    Dating
    {(pendingInterestsCount + unreadNotificationCount) > 0 && (
      <span className="desktop-nav-badge">
        {(pendingInterestsCount + unreadNotificationCount) > 99
          ? "99+"
          : pendingInterestsCount + unreadNotificationCount}
      </span>
    )}
  </button>

  {/* Menyanibi */}
  <button type="button" onClick={() => navigate("/menyanibi")}>
    <FiBookOpen size={18} />
    Menyanibi
  </button>

  {/* Premium */}
  <button type="button" onClick={() => navigate("/premium")}>
    <FiDollarSign size={18} />
    {t("nav.premium") || "Premium"}
  </button>

  {/* WhatsApp */}
  <button
    type="button"
    className="desktop-whatsapp-btn"
    onClick={() => setShowCommunityLinks(true)}
  >
    <span>🟢</span>
    {t("nav.whatsapp") || "WhatsApp"}
  </button>

</div>

        {/* =================================================
            RIGHT CONTROLS
        ================================================= */}

        <div
          className="member-navbar-controls"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            marginLeft: "auto",
          }}
        >

          {/* =================================================
              LANGUAGE
          ================================================= */}

          <div
            style={{
              position:
                "relative",
            }}
          >

            <button
              className="member-navbar-control"
              onClick={(e) => {
                e.stopPropagation();

                setShowLanguageMenu(
                  !showLanguageMenu
                );

                setShowThemeMenu(
                  false
                );

                setShowMenu(
                  false
                );
              }}
              style={{
                width: 40,
                height: 40,
                borderRadius:
                  "50%",
                border: "none",
                background:
                  "white",
                display: "flex",
                alignItems:
                  "center",
                justifyContent:
                  "center",
                cursor:
                  "pointer",
                boxShadow:
                  "0 2px 8px rgba(0,0,0,0.08)",
              }}
            >
              <FiGlobe
                size={19}
                color="#5b21b6"
              />
            </button>

            {showLanguageMenu && (
              <div
                className="dropdown-menu"
                style={{
                  right: 0,
                  top: 48,
                }}
              >

                {[
                  {
                    code: "en",
                    label:
                      "🇬🇧 English",
                  },
                  {
                    code: "rw",
                    label:
                      "🇷🇼 Kinyarwanda",
                  },
                  {
                    code: "fr",
                    label:
                      "🇫🇷 Français",
                  },
                  {
                    code: "sw",
                    label:
                      "🌍 Kiswahili",
                  },
                ].map(
                  (item) => (
                    <button
                      key={
                        item.code
                      }
                      onClick={() => {
                        changeLanguage(
                          item.code
                        );

                        setShowLanguageMenu(
                          false
                        );
                      }}
                      className={
                        language ===
                        item.code
                          ? "active"
                          : ""
                      }
                    >
                      {
                        item.label
                      }
                    </button>
                  )
                )}

              </div>
            )}

          </div>

          {/* =================================================
              THEME
          ================================================= */}

          <div
            style={{
              position:
                "relative",
            }}
          >

            <button
              className="member-navbar-control"
              onClick={(e) => {
                e.stopPropagation();

                setShowThemeMenu(
                  !showThemeMenu
                );

                setShowLanguageMenu(
                  false
                );

                setShowMenu(
                  false
                );
              }}
              style={{
                width: 40,
                height: 40,
                borderRadius:
                  "50%",
                border: "none",
                background:
                  "white",
                display: "flex",
                alignItems:
                  "center",
                justifyContent:
                  "center",
                cursor:
                  "pointer",
                boxShadow:
                  "0 2px 8px rgba(0,0,0,0.08)",
              }}
            >

              {theme ===
              "dark" ? (
                <FiMoon
                  size={19}
                  color="#5b21b6"
                />
              ) : (
                <FiSun
                  size={19}
                  color="#5b21b6"
                />
              )}

            </button>

            {showThemeMenu && (
              <div
                className="dropdown-menu"
                style={{
                  right: 0,
                  top: 48,
                }}
              >

                <button
                  onClick={() => {
                    changeTheme(
                      "light"
                    );

                    setShowThemeMenu(
                      false
                    );
                  }}
                >
                  <FiSun
                    size={16}
                  />
                  Light
                </button>

                <button
                  onClick={() => {
                    changeTheme(
                      "dark"
                    );

                    setShowThemeMenu(
                      false
                    );
                  }}
                >
                  <FiMoon
                    size={16}
                  />
                  Dark
                </button>

              </div>
            )}

          </div>

{/* =================================================
    MENU
================================================= */}

<div
  style={{
    position: "relative",
  }}
>
  <button
    type="button"
    className="member-navbar-control menu-control-btn"
    onClick={(e) => {
      e.stopPropagation();

      setShowMenu(!showMenu);

      setShowLanguageMenu(false);
      setShowThemeMenu(false);
    }}
    aria-label="Open menu"
  >
    <FiMenu
      size={21}
      color="#5b21b6"
    />
  </button>

  {showMenu && (
 <div className="umuhuza-menu-dropdown">

  {/* MENU HEADER */}
  <div className="umuhuza-menu-header">
    <div className="umuhuza-menu-header-icon">
      <FiMenu size={18} />
    </div>
    <div>
      <strong>Menu</strong>
      <span>Manage your UMUHUZA account</span>
    </div>
  </div>

  {/* MY PROFILE */}
  <button
    type="button"
    className="umuhuza-menu-item"
    onClick={() => {
      setShowMenu(false);
      navigate("/profile");
    }}
  >
    <div className="umuhuza-menu-icon profile">
      <FiUser size={19} />
    </div>
    <div className="umuhuza-menu-text">
      <strong>{t("nav.myProfile") || "My Profile"}</strong>
      <span>View and edit your profile</span>
    </div>
    <FiChevronDown className="umuhuza-menu-arrow" size={16} />
  </button>

  {/* INVITE FRIENDS */}
   <button type="button" className="umuhuza-menu-item invite-item"
    onClick={() => {
      setShowMenu(false);
      navigate("/referral");
    }}
  >
    <div className="umuhuza-menu-icon invite">
      <FiGift size={19} />``
    </div>
    <div className="umuhuza-menu-text">
      <strong>{t("nav.inviteFriends") || "Invite Friends"}</strong>
      <span>Invite friends to join UMUHUZA</span>
    </div>
    <FiChevronDown className="umuhuza-menu-arrow" size={16} />
  </button>

  {/* ACCOUNT SETTINGS */}
  <button
    type="button"
    className="umuhuza-menu-item"
    onClick={() => {
      setShowMenu(false);
      navigate("/profile");
    }}
  >
    <div className="umuhuza-menu-icon settings">
      <FiSettings size={19} />
    </div>
    <div className="umuhuza-menu-text">
      <strong>{t("nav.accountSettings") || "Account Settings"}</strong>
      <span>Privacy, security and preferences</span>
    </div>
    <FiChevronDown className="umuhuza-menu-arrow" size={16} />
  </button>

  {/* PRIVACY POLICY */}
  <button
    type="button"
    className="umuhuza-menu-item"
    onClick={() => {
      setShowMenu(false);
      navigate("/privacy-policy");
    }}
  >
    <div className="umuhuza-menu-icon settings">
      <FiShield size={19} />
    </div>
    <div className="umuhuza-menu-text">
      <strong>{t("nav.privacyPolicy") || "Privacy Policy"}</strong>
      <span>How we handle your data</span>
    </div>
    <FiChevronDown className="umuhuza-menu-arrow" size={16} />
  </button>

  {/* CHILD SAFETY */}
  <button
    type="button"
    className="umuhuza-menu-item"
    onClick={() => {
      setShowMenu(false);
      navigate("/child-safety");
    }}
  >
    <div className="umuhuza-menu-icon invite">
      <FiHeart size={19} />
    </div>
    <div className="umuhuza-menu-text">
      <strong>{t("nav.childSafety") || "Child Safety"}</strong>
      <span>18+ only and child protection</span>
    </div>
    <FiChevronDown className="umuhuza-menu-arrow" size={16} />
  </button>

  {/* TERMS OF SERVICE */}
  <button
    type="button"
    className="umuhuza-menu-item"
    onClick={() => {
      setShowMenu(false);
      navigate("/terms");
    }}
  >
    <div className="umuhuza-menu-icon profile">
      <FiFileText size={19} />
    </div>
    <div className="umuhuza-menu-text">
      <strong>{t("nav.terms") || "Terms of Service"}</strong>
      <span>Rules for using UMUHUZA</span>
    </div>
    <FiChevronDown className="umuhuza-menu-arrow" size={16} />
  </button>

</div>
  )}
</div>

        </div>

      </header>

     
      {/* =================================================
          SECONDARY NAV
      ================================================= */}
{/* =================================================
    SECONDARY NAV
================================================= */}
<nav className="member-secondary-nav">

  {/* Messages */}
  <button
    className="secondary-nav-item"
    onClick={() => navigate("/chat")}
  >
    <div className="nav-icon-box">
      <FiMessageCircle size={22} color="white" />
      {unreadMessageCount > 0 && (
        <span className="nav-badge">
          {unreadMessageCount > 99 ? "99+" : unreadMessageCount}
        </span>
      )}
    </div>
    <span>{t("nav.messages") || "Messages"}</span>
  </button>

  {/* Dating (Likes + Interests + Notifications) */}
  <button
    className="secondary-nav-item"
    onClick={() => navigate("/dating")}
  >
    <div className="nav-icon-box">
      <FiHeart size={22} color="white" />
      {(pendingInterestsCount + unreadNotificationCount) > 0 && (
        <span className="nav-badge">
          {(pendingInterestsCount + unreadNotificationCount) > 99
            ? "99+"
            : pendingInterestsCount + unreadNotificationCount}
        </span>
      )}
    </div>
    <span>Dating</span>
  </button>

{/* Menyanibi */}
<button
  className="secondary-nav-item"
  onClick={() => navigate("/menyanibi")}
>
  <div className="nav-icon-box">
    <FiBookOpen size={22} color="white" />
    
    {/* Hard-coded unread badge */}
    <span className="nav-badge">10</span>
  </div>
  <span>Menyanibi</span>
</button>

  {/* Premium */}
  <button
    className="secondary-nav-item"
    onClick={() => navigate("/premium")}
  >
    <div className="nav-icon-box">
      <FiDollarSign size={22} color="white" />
    </div>
    <span>{t("nav.premium") || "Premium"}</span>
  </button>

  {/* WhatsApp */}
  <button
    type="button"
    className="secondary-nav-item whatsapp-nav-item"
    onClick={() => setShowCommunityLinks(true)}
  >
    <div className="nav-icon-box">
      <span style={{ fontSize: 18, color: "white" }}>🟢</span>
    </div>
    <span>{t("nav.whatsapp") || "WhatsApp"}</span>
  </button>

</nav>
      {/* =================================================
          HERO
      ================================================= */}

      <main className="member-main">
<section className="member-welcome">
  <div>
    <span className="welcome-label">
      {"\MURAKAZA NEZA //"} {t("home.welcome") || "WELCOME TO UMUHUZA"}
    </span>

    <h1>
      {t("home.discoverTitle") || "Discover Someone"}
      <br />
      <span>{t("home.discoverSubtitle") || "special today"}</span>
    </h1>

    <p>
      {
       "Iminsi yo kuba wenyine irarangiye! Shakira umukunzi w'inzozi zawe hano maze mwubake ejo hazaza hawe n'uwo mukwiranye"}
    </p>

    {currentUserProfile && (
      <div className="member-location-summary">
        📍 {t("home.near") || "Near"}{" "}
        <strong>
          {currentUserProfile.city || "You"}
        </strong>
        {currentUserProfile.country
          ? `, ${currentUserProfile.country}`
          : ""}
      </div>
    )}
  </div>

  <div className="member-search">
    <FiSearch />
    <input
      type="text"
      placeholder={t("home.searchPlaceholder") || "Search members..."}
      value={search}
      onChange={(e) => setSearch(e.target.value)}
    />
  </div>
</section>


        {error && (
          <div className="member-error">
            {error}
          </div>
        )}





{/* =================================================
    DISCOVERY TABS
================================================= */}

<section className="member-section">
  <div className="section-heading">
    <div>
      <h2>
        💕 {t("home.discoverPeople") || "Discover People"}
      </h2>
      <p>
        {t("home.meaningfulConnection") ||
          "Find people who could be a meaningful connection."}
      </p>
    </div>

    <div className="member-result-count">
      {filteredMembers.length}{" "}
      {filteredMembers.length === 1 ? "person" : "people"}
    </div>
  </div>

  {/* =================================================
      DISCOVERY TABS
  ================================================= */}

  <div className="discovery-tabs">
    {[
      { key: "recommended", label: `💕 ${t("category.recommended") || "Recommended"}` },
      { key: "male", label: `👨 ${t("category.male") || "Male"}` },
      { key: "female", label: `👩 ${t("category.female") || "Female"}` },
      { key: "online", label: `🟢 ${t("category.online") || "Online"}` },
      { key: "diaspora", label: `🌍 ${t("category.diaspora") || "Diaspora"}` },
      { key: "new", label: `✨ ${t("category.new") || "New"}` },
      { key: "verified", label: `✓ ${t("category.verified") || "Verified"}` },
      { key: "nearby", label: `📍 ${t("category.nearby") || "Nearby"}` },
    ].map((tab) => (
      <button
        key={tab.key}
        className={`discovery-tab ${activeCategory === tab.key ? "active" : ""}`}
        onClick={() => {
          setActiveCategory(tab.key);
          setCurrentPage(1);
        }}
      >
        {tab.label}
      </button>
    ))}
  </div>




{/* TOP ADS */}
{/* TOP ADS */}
{/* TOP ADS */}
<div className="menyanibi-top-ad">
  {isDesktop ? (
    <Menyanibi728Ad />
  ) : (
    <AdsterraBanner size="320x50" lazy={false} />
  )}
</div>

  {/* =================================================
      MEMBER CARDS
  ================================================= */}

  {refreshableMembers.length === 0 ? (
    <div className="no-members-card">
      <div className="no-members-icon">💕</div>
      <h3>{t("home.noMembers") || "No matching members yet"}</h3>
      <p>
        {t("home.tryAnother") ||
          "We're still growing the UMUHUZA community. Try another category."}
      </p>
    </div>
  ) : (
    <>
      <div className="member-discovery-grid">



        {currentMembers.map((member, index) => {
          const name =
            member.full_name ||
            member.name ||
            [member.firstName, member.lastName].filter(Boolean).join(" ") ||
            "UMUHUZA Member";

          const photo =
            member.profile_photo_thumb_url ||
            member.profilePhoto ||
            member.profile_photo_url ||
            member.profile_photo ||
            member.photoURL ||
            member.photo_url ||
            member.avatar ||
            member.image ||
            "";

          const age =
            member.age ||
            calculateMemberAge(
              member.date_of_birth ||
                member.dateOfBirth ||
                member.birth_date ||
                member.birthDate
            );

          const interest = getInterestForMember(member.id);
          const isPending = interest?.status === "pending";
          const isConnected = interest?.status === "accepted";

          const photos = getMemberPhotos(member);
          const photoIndex = cardPhotoIndex[member.id] || 0;
          const currentPhoto = photos[photoIndex] || photos[0] || photo;

          return (
            <Fragment key={member.id}>
              <div className="member-card">
                <div className="member-photo-wrapper member-card-photo-stage">
                  {currentPhoto ? (
                    <img
                      src={currentPhoto}
                      alt={name}
                      className="member-photo"
                    />
                  ) : (
                    <div className="member-photo-placeholder">
                      <FiUser size={48} />
                    </div>
                  )}

                  {photos.length > 1 && (
                    <div className="card-photo-count">
                      {photoIndex + 1} / {photos.length}
                    </div>
                  )}

                  {photos.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="card-photo-nav card-photo-prev"
                        onClick={(e) => {
                          e.stopPropagation();
                          goCardPrev(member.id, photos.length);
                        }}
                        aria-label="Previous photo"
                      >
                        ‹
                      </button>
                      <button
                        type="button"
                        className="card-photo-nav card-photo-next"
                        onClick={(e) => {
                          e.stopPropagation();
                          goCardNext(member.id, photos.length);
                        }}
                        aria-label="Next photo"
                      >
                        ›
                      </button>
                    </>
                  )}

                  {member.online && (
                    <span className="member-online-badge">🟢 Online</span>
                  )}

                  {member.verified && (
                    <span className="member-verified-badge">✓ Verified</span>
                  )}
                </div>

                <div className="member-info">
                  <h3>
                    {name}
                    {age ? `, ${age}` : ""}
                  </h3>

                  {(() => {
                    const myCoords = getCoordsFromLocation(
                      currentUserProfile?.city || currentUserProfile?.location
                    );

                    const memberCoords = getCoordsFromLocation(
                      member.city || member.location
                    );

                    const distanceKm =
                      myCoords && memberCoords
                        ? calculateDistanceKm(
                            myCoords.lat,
                            myCoords.lng,
                            memberCoords.lat,
                            memberCoords.lng
                          )
                        : null;

                    return (
                      <p className="member-location-line">
                        📍 {member.city || "Location not added"}
                        {member.country ? `, ${member.country}` : ""}
                        {distanceKm !== null && (
                          <>
                            {" • "}
                            {Number(distanceKm.toFixed(1))} km
                          </>
                        )}
                      </p>
                    );
                  })()}

                  <button
                    className="member-action-btn"
                    onClick={() => {
                      const memberId = member.id || member.uid;
                      navigate(`/member-profile/${memberId}`, {
                        state: { member },
                      });
                    }}
                  >
                    👤 {t("home.viewProfile") || "View Profile"}
                  </button>

                  <button
                    className={`member-action-btn like-btn ${
                      likedMembers.includes(member.id) ? "liked" : ""
                    }`}
                    onClick={() => handleLike(member)}
                  >
                    {likedMembers.includes(member.id)
                      ? `\u2764\uFE0F ${t("home.liked") || "Liked"}`
                      : `♡ ${t("home.like") || "Like"}`}
                  </button>

                  <button
                    className={`member-action-btn interest-btn ${
                      isPending || isConnected ? "sent" : ""
                    }`}
                    onClick={() => handleInterest(member)}
                    disabled={
                      isPending || isConnected || interestLoading === member.id
                    }
                  >
                    {interestLoading === member.id
                      ? "Sending..."
                      : isConnected
                      ? `🤝 ${t("home.connected") || "Connected"}`
                      : isPending
                      ? `✓ ${t("home.interestSent") || "Interest Sent"}`
                      : `💕 ${t("home.sendInterest") || "Send Interest"}`}
                  </button>

                  <button
                    className="member-action-btn chat-btn"
                    onClick={() => handleStartChat(member)}
                  >
                    💬 {t("home.startChat") || "Start Chat"}
                  </button>
                </div>
              </div>

              {/* Banner after every 6 cards */}

{/* 300x250 Banner after the 6th card */}
{/* Native Ad after the 6th member card */}
{index + 1 === 6 && (
  <div className="ad-slot-feed">
    <MenyanibiNativeAd />
  </div>
)}
            </Fragment>
          );
        })}
      </div>






{/* ===================== PAGINATION ===================== */}
{true && (
  <div className="pagination-controls">



    <button
      className="pagination-btn"
      onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
      disabled={currentPage === 1}
    >
      ⏮️ Previous
    </button>

    <span className="pagination-info">
      Page {currentPage} of {totalPages}
    </span>

<button
  className="pagination-btn"
  onClick={() =>
    setCurrentPage((prev) => Math.min(prev + 1, totalPages))
  }
  disabled={currentPage === totalPages}
>
  Next ⏭️
</button>
  </div>
)}
  </>
)}


{/* =================================================
    COMMUNITY LINKS MODAL
================================================= */}
{showCommunityLinks && (
  <div
    className="community-overlay"
    onClick={() => setShowCommunityLinks(false)}
  >
    <div
      className="community-modal"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="community-header">
        <div>
          <h3>Join Our Community {"\u2764\uFE0F"}</h3>
          <p>Connect with real people on WhatsApp & Telegram</p>
        </div>
        <button
          className="community-close"
          onClick={() => setShowCommunityLinks(false)}
        >
          ✕
        </button>
      </div>

      <div className="community-options">
        {/* WhatsApp Group */}
        <a
          href="https://chat.whatsapp.com/C3ROYojL9TvDP7C4OtIkcx?s=cl&p=a&iam=2"
          target="_blank"
          rel="noopener noreferrer"
          className="community-btn whatsapp-group"
        >
          <div className="community-icon">🟢</div>
          <div className="community-text">
            <strong>WhatsApp Group</strong>
            <span>Join the main community group</span>
          </div>
        </a>

        {/* WhatsApp Channel */}
        <a
          href="https://whatsapp.com/channel/0029Vb8tQ95ISTkDtauHpV2b"
          target="_blank"
          rel="noopener noreferrer"
          className="community-btn whatsapp-channel"
        >
          <div className="community-icon">📢</div>
          <div className="community-text">
            <strong>WhatsApp Channel</strong>
            <span>Get updates & announcements</span>
          </div>
        </a>

        {/* Telegram */}
        <a
          href="https://t.me/+jIyn-yrHlC5jYWM0"
          target="_blank"
          rel="noopener noreferrer"
          className="community-btn telegram"
        >
          <div className="community-icon">✈️</div>
          <div className="community-text">
            <strong>Telegram</strong>
            <span>Join our Telegram community</span>
          </div>
        </a>
      </div>
    </div>
  </div>
)}

        </section>

      </main>

      {showMatchPopup && matchedPerson && (
  <div className="match-popup-overlay">
    <div className="match-popup">
      <button
        type="button"
        className="match-popup-close"
        onClick={() => setShowMatchPopup(false)}
      >
        ✕
      </button>

      <h1 className="match-popup-title">It's a</h1>

      <div className="match-popup-photos">
        <div className="match-photo match-photo-left">
          {(currentUserProfile?.profile_photo_url ||
            currentUserProfile?.profilePhoto) && (
            <img
              src={
                currentUserProfile.profile_photo_url ||
                currentUserProfile.profilePhoto
              }
              alt="You"
            />
          )}
        </div>
        <div className="match-photo match-photo-right">
          {matchedPerson.photo ? (
            <img src={matchedPerson.photo} alt={matchedPerson.name} />
          ) : (
            <div className="match-photo-placeholder">💕</div>
          )}
        </div>
      </div>

      <h2 className="match-popup-match">Match</h2>

      <p className="match-popup-subtitle">
        You matched with <strong>{matchedPerson.name}</strong>
      </p>

      <div className="match-suggestions">
        {MATCH_SUGGESTIONS.slice(0, 4).map((text) => (
          <button
            key={text}
            type="button"
            className="match-suggestion-chip"
            onClick={() => {
              setShowMatchPopup(false);
              navigate("/chat", {
                state: {
                  selectedUserId: matchedPerson.id,
                  prefillMessage: text,
                },
              });
            }}
          >
            {text}
          </button>
        ))}
      </div>

      <button
        type="button"
        className="match-send-btn"
        onClick={() => {
          setShowMatchPopup(false);
          navigate("/chat", {
            state: { selectedUserId: matchedPerson.id },
          });
        }}
      >
        Send Message
      </button>
    </div>
  </div>
)}

      <MembershipRequiredModal
        open={showMembershipModal}
        onClose={() => setShowMembershipModal(false)}
      />

    </div>
  );
}

export default MemberHome;
