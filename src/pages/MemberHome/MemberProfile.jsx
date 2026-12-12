import "./MemberProfile.css";
import { useEffect, useState } from "react";
import { useNavigate, useLocation, useParams } from "react-router-dom";
import umurangaLogo from "../../assets/umuranga.logo/UMURANGA.COM.png";
import { useAppPreferences } from "../../context/AppPreferencesContext";

import {
  FiArrowLeft,
  FiHeart,
  FiMessageCircle,
  FiMapPin,
  FiCheckCircle,
} from "react-icons/fi";

import { supabase } from "../../lib/supabase";
import { checkMyMembershipAccess } from "../../lib/membership";
import MembershipRequiredModal from "../../components/MembershipRequiredModal";

// =====================================================
// FORMAT LABELS
// =====================================================
const formatLabel = (value) => {
  if (!value) return null;

  const map = {
    single: "Single",
    divorced: "Divorced",
    widowed: "Widowed",
    separated: "Separated",
    men: "Men",
    women: "Women",
    "men-and-women": "Men & Women",
    marriage: "Marriage",
    "serious-relationship": "Serious Relationship",
    friendship: "Friendship",
    "getting-to-know": "Getting to Know Someone",
  };

  return map[value] || value;
};

function MemberProfile() {
  const navigate = useNavigate();
  const { t } = useAppPreferences();
  const location = useLocation();
  const { uid } = useParams();

  const [member, setMember] = useState(location.state?.member || null);
  const [loading, setLoading] = useState(!location.state?.member);
  const [error, setError] = useState("");
  const [showMembershipModal, setShowMembershipModal] = useState(false);

  const [currentUser, setCurrentUser] = useState(null);
  const [liked, setLiked] = useState(false);
  const [interestSent, setInterestSent] = useState(false);
  const [interestLoading, setInterestLoading] = useState(false);
  const [likeLoading, setLikeLoading] = useState(false);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const SMARTLINK = "https://asiafilm.org/4/50514a614d2e143b412673cc5cc60801";

  // =====================================================
  // LOAD CURRENT USER
  // =====================================================
  useEffect(() => {
    const loadUser = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setCurrentUser(user || null);
    };
    loadUser();
  }, []);

  // Reset gallery when member changes
  useEffect(() => {
    setActivePhotoIndex(0);
  }, [member?.id]);

  // =====================================================
  // LOAD MEMBER FROM SUPABASE (when page is refreshed)
  // =====================================================
  useEffect(() => {
    if (member || !uid) return;

    const loadMember = async () => {
      try {
        setLoading(true);
        setError("");

        const { data, error: fetchError } = await supabase
          .from("profiles")
          .select("*")
          .eq("id", uid)
          .maybeSingle();

        if (fetchError) throw fetchError;

        if (!data) {
          setError("Member profile not found");
          setMember(null);
          return;
        }

        setMember({
          id: data.id,
          full_name:
            data.full_name || data.first_name || data.name || "UMUHUZA Member",
          firstName: data.first_name || data.firstName || "",
          lastName: data.last_name || data.lastName || "",
          age: data.age || null,
          city: data.city || "",
          country: data.country || "",
          profile_photo_url:
            data.profile_photo_url || data.profilePhoto || "",
          profilePhoto: data.profile_photo_url || data.profilePhoto || "",
          about: data.about || data.aboutYou || "",
          lookingFor: data.looking_for || data.lookingFor || "",
          verified: data.verified || false,
          online: data.online || false,
          gender: data.gender || "",
          ...data,
        });
      } catch (err) {
        console.error("Error loading member:", err);
        setError(t("memberProfile.loadError") || "Unable to load profile");
      } finally {
        setLoading(false);
      }
    };

    loadMember();
  }, [uid, member, t]);

  // =====================================================
  // CHECK IF ALREADY LIKED / INTEREST SENT
  // =====================================================
  useEffect(() => {
    if (!currentUser?.id || !member?.id) return;

    const checkStatus = async () => {
      const { data: likeData } = await supabase
        .from("likes")
        .select("id")
        .eq("likerId", currentUser.id)
        .eq("likedId", member.id)
        .maybeSingle();

      if (likeData) setLiked(true);

      const { data: interestData } = await supabase
        .from("interests")
        .select("id")
        .eq("senderId", currentUser.id)
        .eq("receiverId", member.id)
        .maybeSingle();

      if (interestData) setInterestSent(true);
    };

    checkStatus();
  }, [currentUser?.id, member?.id]);

  // =====================================================
  // LIKE / UNLIKE
  // =====================================================
  const handleLike = async () => {
    if (!currentUser) {
      navigate("/login");
      return;
    }

    if (!member?.id || likeLoading) return;

    setLikeLoading(true);

    try {
      if (liked) {
        const { error } = await supabase
          .from("likes")
          .delete()
          .eq("likerId", currentUser.id)
          .eq("likedId", member.id);

        if (error) throw error;
        setLiked(false);
      } else {
        const membershipAllowed = await checkMyMembershipAccess();

        if (!membershipAllowed) {
          setShowMembershipModal(true);
          return;
        }

        const { error } = await supabase.from("likes").insert({
          likerId: currentUser.id,
          likedId: member.id,
          createdAt: new Date().toISOString(),
        });

        if (error && error.code !== "23505") throw error;

        setLiked(true);

        await supabase.from("notifications").insert({
          user_id: member.id,
          type: "like",
          title: "New Like \u2764\uFE0F",
          message: "Someone liked your profile",
          related_user_id: currentUser.id,
          is_read: false,
        });
      }
    } catch (err) {
      console.error("Like error:", err);
      alert(err.message || "Unable to like this member.");
    } finally {
      setLikeLoading(false);
    }
  };

  // =====================================================
  // SEND INTEREST
  // =====================================================
  const handleInterest = async () => {
    if (!currentUser) {
      navigate("/login");
      return;
    }

    if (!member?.id || interestSent || interestLoading) return;

    setInterestLoading(true);

    try {
      const { data: existing } = await supabase
        .from("interests")
        .select("id")
        .eq("senderId", currentUser.id)
        .eq("receiverId", member.id)
        .maybeSingle();

      if (existing) {
        setInterestSent(true);
        return;
      }

      
      const membershipAllowed = await checkMyMembershipAccess();

      if (!membershipAllowed) {
        setShowMembershipModal(true);
        return;
      }

      const senderName =
        currentUser.user_metadata?.full_name ||
        currentUser.user_metadata?.name ||
        "UMUHUZA Member";

      const { error } = await supabase
        .from("interests")
        .insert({
          senderId: currentUser.id,
          receiverId: member.id,
          status: "pending",
          createdAt: new Date().toISOString(),
        })
        .select()
        .single();

      if (error) throw error;

      await supabase.from("notifications").insert({
        user_id: member.id,
        type: "interest",
        title: "New Interest \uD83D\uDC95",
        message: `${senderName} is interested in you`,
        related_user_id: currentUser.id,
        is_read: false,
      });

      setInterestSent(true);
    } catch (err) {
      console.error("Interest error:", err);
      alert(
        t("memberProfile.interestError") ||
          err.message ||
          "Unable to send interest."
      );
    } finally {
      setInterestLoading(false);
    }
  };

  // =====================================================
  // START CHAT
  // =====================================================
  const handleChat = () => {
    if (!currentUser) {
      alert("Please log in before starting a chat.");
      navigate("/login");
      return;
    }

    if (!member?.id) {
      alert("Unable to identify this member.");
      return;
    }

    if (member.id === currentUser.id) {
      alert("You cannot start a chat with yourself.");
      return;
    }

    navigate("/chat", {
      state: {
        selectedUserId: member.id,
        member: member,
      },
    });
  };

  // =====================================================
  // LOADING STATE
  // =====================================================
  if (loading) {
    return (
      <div className="member-profile-page">
        <div
          style={{
            minHeight: "60vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          <div style={{ fontSize: 40 }}>&#x2764;&#xFE0F;</div>
          <p>{t("memberProfile.loading")}</p>
        </div>
      </div>
    );
  }

  // =====================================================
  // NOT FOUND
  // =====================================================
  if (!member || error) {
    return (
      <div className="member-profile-page">
        <div className="profile-not-found-card">
          <div className="profile-not-found-icon">&#x2764;&#xFE0F;</div>
          <h2>{t("memberProfile.notFound")}</h2>
          <p>{error || t("memberProfile.notFoundDescription")}</p>
          <button
            className="back-to-members-btn"
            onClick={() => navigate("/member-home")}
          >
            <FiArrowLeft /> {t("memberProfile.backToMembers")}
          </button>
        </div>
      </div>
    );
  }

  // =====================================================
  // DISPLAY VALUES
  // =====================================================
  const name =
    member.full_name ||
    member.firstName ||
    member.name ||
    [member.firstName, member.lastName].filter(Boolean).join(" ") ||
    "UMUHUZA Member";

  const photo =
    member.profile_photo_url ||
    member.profilePhoto ||
    member.photoURL ||
    member.image ||
    "";

  const allPhotos = (() => {
    let list = [];

    if (Array.isArray(member.profile_photos)) {
      list = member.profile_photos.filter(Boolean);
    } else if (typeof member.profile_photos === "string") {
      try {
        const parsed = JSON.parse(member.profile_photos);
        if (Array.isArray(parsed)) list = parsed.filter(Boolean);
      } catch {
        // ignore
      }
    }

    if (list.length > 0) return list;
    if (photo) return [photo];
    return [];
  })();

  const age = member.age || null;
  const locationText = [member.city, member.country]
    .filter(Boolean)
    .join(", ");


      const goPrevPhoto = () => {
    if (allPhotos.length <= 1) return;
    setActivePhotoIndex((i) =>
      i === 0 ? allPhotos.length - 1 : i - 1
    );
  };

  const goNextPhoto = () => {
    if (allPhotos.length <= 1) return;
    setActivePhotoIndex((i) =>
      i === allPhotos.length - 1 ? 0 : i + 1
    );
  };

  // =====================================================
  // MAIN UI
  // =====================================================
  return (
    <div className="member-profile-page">
      {/* Top Bar */}
      <div className="profile-topbar">
        <button className="back-btn" onClick={() => navigate("/member-home")}>
          <FiArrowLeft /> {t("memberProfile.backToDiscovery")}
        </button>

        <div className="likes-logo">
          <img
            src={umurangaLogo}
            alt="UMUHUZA"
            style={{ height: 60, objectFit: "contain" }}
          />
        </div>
      </div>






      {/* Hero Section */}
      <section className="profile-hero">




        <div className="profile-photo-wrapper">
          {allPhotos.length > 0 ? (
            <div className="profile-photo-stage">
              <img
                src={allPhotos[activePhotoIndex] || allPhotos[0]}
                alt={name}
                className="large-profile-photo"
              />

              {/* Counter top-right */}
              {allPhotos.length > 1 && (
                <div className="photo-count-badge">
                  &#x1F5BC; {activePhotoIndex + 1} / {allPhotos.length}
                </div>
              )}

              {/* Prev / Next on the sides */}
              {allPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    className="photo-nav-btn photo-nav-prev"
                    onClick={goPrevPhoto}
                    aria-label="Previous photo"
                  >
                    &#x2039;
                  </button>
                  <button
                    type="button"
                    className="photo-nav-btn photo-nav-next"
                    onClick={goNextPhoto}
                    aria-label="Next photo"
                  >
                    &#x203A;
                  </button>
                </>
              )}

              {/* Dots centered at bottom of image */}
              {allPhotos.length > 1 && (
                <div className="photo-dots">
                  {allPhotos.map((_, index) => (
                    <button
                      key={index}
                      type="button"
                      className={
                        index === activePhotoIndex
                          ? "photo-dot active"
                          : "photo-dot"
                      }
                      onClick={() => setActivePhotoIndex(index)}
                      aria-label={`Photo ${index + 1}`}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="large-profile-photo placeholder">
              <span style={{ fontSize: 80 }}>&#x2764;&#xFE0F;</span>
            </div>
          )}

          {member.online && (
            <div className="photo-online-badge">
              <span></span> {t("memberProfile.onlineNow")}
            </div>
          )}
        </div>



        {/* Info */}
        <div className="profile-main-info">
          <div className="profile-status-row">
            {member.online && (
              <span className="online-badge">
                <span className="status-dot"></span>{" "}
                {t("memberProfile.onlineNow")}
              </span>
            )}
            {member.verified && (
              <span className="verified-badge">
                <FiCheckCircle /> {t("memberProfile.verified")}
              </span>
            )}
          </div>

          <h1>
            {name}
            {age ? `, ${age}` : ""}
          </h1>

          {locationText && (
            <p className="profile-location">
              <FiMapPin /> {locationText}
            </p>
          )}

          {member.lookingFor && (
            <div className="looking-for-badge">
              &#x2764;&#xFE0F; {t("memberProfile.lookingFor")}: {member.lookingFor}
            </div>
          )}

          {/* Action Buttons */}
          <div className="profile-actions">
            <button
              className={`profile-like-btn ${liked ? "liked" : ""}`}
              onClick={handleLike}
            >
              <FiHeart />
              {liked ? t("memberProfile.liked") : t("memberProfile.like")}
            </button>

            <button
              className={`profile-interest-btn ${
                interestSent ? "interest-sent" : ""
              }`}
              onClick={handleInterest}
              disabled={interestSent || interestLoading}
            >
              {interestLoading
                ? t("memberProfile.sending")
                : interestSent
                ? t("memberProfile.interestSent")
                : t("memberProfile.sendInterest")}
            </button>

            <button className="profile-chat-btn" onClick={handleChat}>
              <FiMessageCircle />
              {t("memberProfile.startChat")}
            </button>
          </div>

<p style={{ marginTop: 12, fontSize: 13, color: "#7c3aed" }}>
  send message to start chat for free
</p>

{/* ===== SMARTLINK / OFFER BUTTON ===== */}
<a
  href={SMARTLINK}
  target="_blank"
  rel="noopener noreferrer"
  className="profile-offer-btn"
>
  🎁 Special Offer
</a>
        </div>
      </section>

      {/* Content */}
      <section className="profile-content">
        {/* ABOUT */}
        <div className="profile-section">
          <div className="section-title">
            <span className="section-icon">&#x1F495;</span>
            {t("memberProfile.about") || "About"} {name.split(" ")[0]}
          </div>
          <p>
            {member.about ||
              member.aboutYou ||
              t("memberProfile.defaultAbout") ||
              "This member hasn't written about themselves yet."}
          </p>
        </div>

        {/* MORE ABOUT */}
        {(member.personal_status ||
          member.looking_for_gender ||
          member.relation_goal) && (
          <div className="profile-section">
            <div className="section-title">
              <span className="section-icon">&#x1F464;</span>
              More About {name.split(" ")[0]}
            </div>

            <div className="about-details-grid">
              {member.personal_status && (
                <div className="about-detail-item">
                  <span className="detail-label">Personal Status</span>
                  <span className="detail-value">
                    {formatLabel(member.personal_status)}
                  </span>
                </div>
              )}

              {member.looking_for_gender && (
                <div className="about-detail-item">
                  <span className="detail-label">Looking For</span>
                  <span className="detail-value">
                    {formatLabel(member.looking_for_gender)}
                  </span>
                </div>
              )}

              {member.relation_goal && (
                <div className="about-detail-item">
                  <span className="detail-label">Relationship Goal</span>
                  <span className="detail-value">
                    {formatLabel(member.relation_goal)}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* INTERESTS */}
        <div className="profile-section">
          <div className="section-title">
            <span className="section-icon">&#x2764;&#xFE0F;</span>
            <h2>{t("memberProfile.interests") || "Interests"}</h2>
          </div>

          <div className="profile-interests">
            {(() => {
              let interests =
                member.interests ||
                member.hobbies ||
                member.user_interests ||
                [];

              if (typeof interests === "string") {
                interests = interests
                  .split(",")
                  .map((i) => i.trim())
                  .filter(Boolean);
              }

              if (!Array.isArray(interests)) {
                interests = [];
              }

              if (interests.length === 0) {
                return (
                  <p style={{ color: "#9ca3af", fontSize: 14 }}>
                    No interests added yet.
                  </p>
                );
              }

              return interests.map((interest, index) => (
                <span key={index}>{interest}</span>
              ));
            })()}
          </div>
        </div>

        {/* LOOKING FOR */}
        <div className="profile-section looking-section">
          <div className="section-title">
            <span className="section-icon">&#x1F495;</span>
            <h2>
              {t("memberProfile.lookingForTitle") ||
                "What They're Looking For"}
            </h2>
          </div>
          <div className="connection-box">
            <div className="connection-icon">&#x2764;&#xFE0F;</div>
            <div>
              <h3>
                {formatLabel(member.relation_goal) ||
                  member.lookingFor ||
                  t("memberProfile.meaningfulConnection") ||
                  "Meaningful connection"}
              </h3>
              <p>
                {t("memberProfile.lookingForDescription") ||
                  "This person is looking for a genuine and meaningful connection."}
              </p>
            </div>
          </div>
        </div>

        {/* SAFETY */}
        <div className="profile-safety">
          <div className="safety-icon">
            <FiCheckCircle />
          </div>
          <div>
            <strong>{t("memberProfile.staySafe") || "Stay Safe"}</strong>
            <p>
              {t("memberProfile.safetyDescription") ||
                "Never share personal financial information and always meet in public places."}
            </p>
          </div>
        </div>
      </section>

      <MembershipRequiredModal
        open={showMembershipModal}
        onClose={() => setShowMembershipModal(false)}
      />
    </div>
  );
}

export default MemberProfile;