import "./Profile.css";

import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";

import umurangaLogo from "../../assets/umuranga.logo/UMURANGA.COM.png";
import {
  FiArrowLeft,
  FiUser,
  FiHeart,
  FiMapPin,
  FiBell,
  FiLock,
  FiShield,
  FiSettings,
  FiHelpCircle,
  FiLogOut,
  FiTrash2,
  FiCamera,
  FiChevronRight,
  FiEdit3,
  FiEye,
  FiMail,
  FiUpload,
  FiCheckCircle,
} from "react-icons/fi";

import { supabase } from "../../lib/supabase";
import { useAppPreferences } from "../../context/AppPreferencesContext";

const MAX_PHOTO_SIZE = 4 * 1024 * 1024; // 4 MB

function Profile() {
  const navigate = useNavigate();
  const { t } = useAppPreferences();
  

  const [currentUser, setCurrentUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const fileInputRef = useRef(null);
  const [uploadingAdditionalPhoto, setUploadingAdditionalPhoto] = useState(false);
const [additionalPhotoError, setAdditionalPhotoError] = useState("");
const additionalPhotoInputRefs = useRef({});
  

  // =====================================================
  // AUTH
  // =====================================================
  useEffect(() => {
    let mounted = true;

    const getSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (mounted) {
        setCurrentUser(session?.user ?? null);
        if (!session?.user) {
          setProfile(null);
          setLoading(false);
        }
      }
    };

    getSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        if (mounted) {
          setCurrentUser(session?.user ?? null);
          if (!session?.user) {
            setProfile(null);
            setLoading(false);
          }
        }
      }
    );

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // =====================================================
  // LOAD PROFILE
  // =====================================================
  useEffect(() => {
    if (!currentUser) return;

    let active = true;
    setLoading(true);
    setError("");

    const loadProfile = async () => {
      const { data, error: fetchError } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", currentUser.id)
        .maybeSingle();

      if (!active) return;

      if (fetchError) {
        console.error(fetchError);
        setError("Unable to load your profile.");
        setLoading(false);
        return;
      }

      if (data) {
        setProfile({ id: currentUser.id, ...data });
      } else {
        setProfile({
          id: currentUser.id,
          firstName: currentUser.user_metadata?.full_name || "",
          email: currentUser.email || "",
        });
      }

      setLoading(false);
    };

    loadProfile();

    const channel = supabase
      .channel(`profile-${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${currentUser.id}`,
        },
        () => loadProfile()
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [currentUser]);

  // =====================================================
  // UPLOAD PHOTO TO SUPABASE STORAGE
  // =====================================================
  const openPhotoPicker = () => {
    setPhotoError("");
    fileInputRef.current?.click();
  };

  // =====================================================
// COMPRESS IMAGE (reduces size to ~200-300KB)
// =====================================================
const compressImage = (file, quality = 0.7, maxWidth = 800) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);

    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target.result;

      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;

        // Resize if too large
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Compression failed"));
              return;
            }
            // Create a new File from the blob
            const compressedFile = new File([blob], file.name, {
              type: "image/jpeg",
              lastModified: Date.now(),
            });
            resolve(compressedFile);
          },
          "image/jpeg",
          quality // 0.7 = good balance between quality and size
        );
      };

      img.onerror = () => reject(new Error("Failed to load image"));
    };

    reader.onerror = () => reject(new Error("Failed to read file"));
  });
};




const handlePhotoUpload = async (event) => {
  const file = event.target.files?.[0];
  if (!file || !currentUser) return;

  const allowedTypes = ["image/jpeg", "image/jpg", "image/png", "image/webp"];

  if (!allowedTypes.includes(file.type)) {
    setPhotoError("Only JPG, PNG, and WEBP images are allowed.");
    event.target.value = "";
    return;
  }

  try {
    setUploadingPhoto(true);
    setPhotoError("");

// Check original image size (maximum 4 MB)
if (file.size > MAX_PHOTO_SIZE) {
  setPhotoError("Image must be smaller than 4 MB.");
  event.target.value = "";
  return;
}

    // ===============================
    // 1. Compress the image
    // ===============================
    const compressedFile = await compressImage(file, 0.7, 800);

    // ===============================
    // 2. Request secure R2 upload URL
    // ===============================
    const { data, error } = await supabase.functions.invoke(
      "r2-upload-url",
      {
        body: {
          category: "avatar",
          role: "main",
          contentType: "image/jpeg",
          fileSize: compressedFile.size,
          index: 0,
        },
      }
    );

    if (error) {
      throw new Error(
        `Unable to prepare avatar upload: ${error.message}`
      );
    }

    if (!data?.uploadUrl || !data?.objectKey) {
      throw new Error("Invalid Cloudflare upload response.");
    }

    // ===============================
    // 3. Upload image directly to R2
    // ===============================
    const uploadResponse = await fetch(data.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": "image/jpeg",
      },
      body: compressedFile,
    });

    if (!uploadResponse.ok) {
      throw new Error(
        `Cloudflare upload failed (${uploadResponse.status}).`
      );
    }

  
    // ===============================
    // 4. Generate public R2 URL
    // ===============================
    const encodedKey = data.objectKey
      .split("/")
      .map(encodeURIComponent)
      .join("/");

    const publicUrl = `https://media.umuhuza.online/${encodedKey}`;

    // ===============================
    // 5. Save URL in profiles table
    // ===============================
    const { error: updateError } = await supabase
      .from("profiles")
      .update({
        profile_photo_url: publicUrl,
        updated_at: new Date().toISOString(),
      })
      .eq("id", currentUser.id);

    if (updateError) throw updateError;

    // ===============================
    // 6. Update UI
    // ===============================
    setProfile((prev) => ({
      ...prev,
      profile_photo_url: publicUrl,
    }));

  } catch (err) {
    console.error("Photo upload error:", err);
    setPhotoError(err.message || "Unable to upload photo.");
  } finally {
    setUploadingPhoto(false);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }
};


  // =====================================================
  // DELETE PHOTO
  // =====================================================
  const handleDeletePhoto = async () => {
    if (!currentUser || !profile?.profile_photo_url) return;

    const confirmed = window.confirm("Are you sure you want to delete your profile photo?");
    if (!confirmed) return;

    try {
      setUploadingPhoto(true);
      setPhotoError("");

      // Remove from profiles table
      const { error } = await supabase
        .from("profiles")
        .update({
          profile_photo_url: null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", currentUser.id);

      if (error) throw error;

      setProfile((prev) => ({
        ...prev,
        profile_photo_url: null,
      }));
    } catch (err) {
      console.error("Delete photo error:", err);
      setPhotoError(err.message || "Unable to delete photo.");
    } finally {
      setUploadingPhoto(false);
    }
  };



  // =====================================================
  // ADDITIONAL PROFILE PHOTOS
  // =====================================================

  const getPhotoArray = (value) => {
    if (Array.isArray(value)) return value;

    if (typeof value === "string") {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    return [];
  };

  const getAdditionalPhotos = () => {
    const urls = getPhotoArray(profile?.profile_photos);
    const paths = getPhotoArray(profile?.profile_photo_paths);

    return [1, 2, 3].map((index) => ({
      url: urls[index] || null,
      path: paths[index] || null,
    }));
  };

  const handleAdditionalPhotoUpload = async (event, slotIndex) => {
    const file = event.target.files?.[0];

    if (!file || !currentUser) return;

    const allowedTypes = [
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp",
    ];

    try {
      setAdditionalPhotoError("");

      if (!allowedTypes.includes(file.type)) {
        throw new Error("Only JPG, PNG, and WEBP images are allowed.");
      }

      if (file.size > MAX_PHOTO_SIZE) {
        throw new Error("Image must be smaller than 4 MB.");
      }

      const urls = getPhotoArray(profile?.profile_photos);
      const paths = getPhotoArray(profile?.profile_photo_paths);

      if (urls.length !== paths.length || urls.length < 1) {
        throw new Error(
          "Your existing profile photo records need attention before adding more photos."
        );
      }

      if (urls.length >= 4 || paths.length >= 4) {
        throw new Error("You can add a maximum of 3 additional photos.");
      }

      // Use the next available gallery position.
      const index = paths.length;

      if (index < 1 || index > 3) {
        throw new Error("No additional photo slots are available.");
      }

      setUploadingAdditionalPhoto(true);

      // 1. Compress image
      const compressedFile = await compressImage(file, 0.7, 800);

      // 2. Request R2 upload URL
      const { data, error } = await supabase.functions.invoke(
        "r2-upload-url",
        {
          body: {
            category: "profile",
            role: "additional",
            contentType: "image/jpeg",
            fileSize: compressedFile.size,
            index,
          },
        }
      );

      if (error) {
        throw new Error(`Unable to prepare upload: ${error.message}`);
      }

      if (!data?.success || !data?.uploadUrl || !data?.objectKey) {
        throw new Error("Invalid Cloudflare upload response.");
      }

      // 3. Upload directly to R2
      const uploadResponse = await fetch(data.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": "image/jpeg",
        },
        body: compressedFile,
      });

      if (!uploadResponse.ok) {
        throw new Error(`Cloudflare upload failed (${uploadResponse.status}).`);
      }

      // 4. Generate public URL
      const encodedKey = data.objectKey
        .split("/")
        .map(encodeURIComponent)
        .join("/");

      const publicUrl = `https://media.umuhuza.online/${encodedKey}`;

      // 5. Update profile database
      const updatedUrls = [...urls, publicUrl];
      const updatedPaths = [...paths, data.objectKey];

      const { error: updateError } = await supabase
        .from("profiles")
        .update({
          profile_photos: updatedUrls,
          profile_photo_paths: updatedPaths,
          profile_photo_count: updatedPaths.length,
          updated_at: new Date().toISOString(),
        })
        .eq("id", currentUser.id);

      if (updateError) throw updateError;

      // 6. Update UI
      setProfile((prev) => ({
        ...prev,
        profile_photos: updatedUrls,
        profile_photo_paths: updatedPaths,
        profile_photo_count: updatedPaths.length,
      }));

    } catch (err) {
      console.error("Additional photo upload error:", err);
      setAdditionalPhotoError(err.message || "Unable to add photo.");
    } finally {
      setUploadingAdditionalPhoto(false);
      event.target.value = "";
    }
  };

  // =====================================================
  // DELETE ADDITIONAL PHOTO
  // =====================================================

  const handleDeleteAdditionalPhoto = async (photoIndex) => {
    if (!currentUser) return;

    const urls = getPhotoArray(profile?.profile_photos);
    const paths = getPhotoArray(profile?.profile_photo_paths);

    const objectKey = paths[photoIndex];

    if (photoIndex <= 0 || !objectKey || !urls[photoIndex]) {
      setAdditionalPhotoError("Unable to identify this additional photo.");
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to delete this additional photo?"
    );

    if (!confirmed) return;

    try {
      setUploadingAdditionalPhoto(true);
      setAdditionalPhotoError("");

      // The Edge Function verifies ownership,
      // updates the database and deletes the R2 object.
      const { data, error } = await supabase.functions.invoke(
        "r2-delete",
        {
          body: {
            objectKey,
          },
        }
      );

      if (error) {
        throw new Error(`Unable to delete photo: ${error.message}`);
      }

      if (!data?.success) {
        throw new Error(data?.error || "Photo deletion failed.");
      }

      const updatedUrls = urls.filter(
        (_url, index) => index !== photoIndex
      );

      const updatedPaths = paths.filter(
        (_path, index) => index !== photoIndex
      );

      setProfile((prev) => ({
        ...prev,
        profile_photos: updatedUrls,
        profile_photo_paths: updatedPaths,
        profile_photo_count: updatedPaths.length,
      }));

      if (data.cleanupPending) {
        setAdditionalPhotoError(
          "Photo removed from your profile, but R2 cleanup needs attention."
        );
      }

    } catch (err) {
      console.error("Additional photo deletion error:", err);
      setAdditionalPhotoError(err.message || "Unable to delete photo.");
    } finally {
      setUploadingAdditionalPhoto(false);
    }
  };


  // =====================================================
  // PROFILE COMPLETION
  // =====================================================
  const calculateProfileCompletion = () => {
    if (!profile) return 0;

    const fields = [
      { value: profile.full_name || profile.firstName, weight: 10 },
      { value: profile.gender, weight: 10 },
      { value: profile.date_of_birth || profile.dateOfBirth, weight: 10 },
      { value: profile.country, weight: 10 },
      { value: profile.city, weight: 10 },
      { value: profile.looking_for || profile.lookingFor, weight: 10 },
      { value: profile.looking_for_gender || profile.lookingForGender, weight: 10 },
      { value: profile.profile_photo_url, weight: 15 },
      { value: profile.about || profile.aboutYou, weight: 15 },
    ];

    let percentage = 0;
    fields.forEach((field) => {
      if (field.value !== undefined && field.value !== null && String(field.value).trim() !== "") {
        percentage += field.weight;
      }
    });

    return Math.min(percentage, 100);
  };

  const profileCompletion = calculateProfileCompletion();

  const getCompletionMessage = () => {
    if (profileCompletion >= 100) return t("profileComplete") || "Your profile is complete!";
    if (profileCompletion >= 80) return t("almostThere") || "Almost there!";
    if (profileCompletion >= 50) return t("profileLookingGood") || "Looking good!";
    return t("completeProfile") || "Complete your profile to get better matches.";
  };

  // =====================================================
  // DISPLAY HELPERS
  // =====================================================
  const profilePhoto = profile?.profile_photo_url || null;

  const displayName =
    profile?.full_name ||
    profile?.firstName ||
    profile?.name ||
    currentUser?.user_metadata?.full_name ||
    "UMUHUZA Member";

  const locationText = [profile?.city, profile?.country].filter(Boolean).join(", ");

  // =====================================================
  // ACTIONS
  // =====================================================
  const handleSignOut = async () => {
    try {
      setSigningOut(true);
      await supabase.auth.signOut();
      navigate("/login");
    } catch (err) {
      console.error(err);
      setError("Unable to sign out.");
      setSigningOut(false);
    }
  };

  // =====================================================
  // NOT LOGGED IN
  // =====================================================
  if (!currentUser && !loading) {
    return (
      <div className="profile-page">
        <div className="profile-empty-card">
          <div className="profile-empty-icon">❤️</div>
          <h2>Please log in</h2>
          <p>You need to be logged in to view your UMUHUZA profile.</p>
          <button
            type="button"
            className="profile-primary-btn"
            onClick={() => navigate("/login")}
          >
            Go to Login
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="profile-page">
        <div className="profile-loading-card">
          <div className="profile-loading-icon">❤️</div>
          <h2>Loading Your Profile...</h2>
          <p>We're getting your UMUHUZA profile ready.</p>
        </div>
      </div>
    );
  }

  // =====================================================
  // MAIN UI
  // =====================================================
  return (
    <div className="profile-page">
      <header className="profile-header">
        <button
          type="button"
          className="profile-back-btn"
          onClick={() => navigate("/member-home")}
        >
          <FiArrowLeft />
          <span>{t("back") || "Back"}</span>
        </button>

        <div className="premium-logo">
  <img src={umurangaLogo} alt="UMUHUZA" />
</div>

        <div className="profile-header-title">
          <FiUser />
          <span>{t("profile") || "Profile"}</span>
        </div>
      </header>

      {error && <div className="profile-error">{error}</div>}

      <main className="profile-main">
        <section className="profile-hero-card">
          {/* PHOTO */}
          <div className="profile-photo-container">
            {profilePhoto ? (
              <img
                src={profilePhoto}
                alt={displayName}
                className="profile-main-photo"
              />
            ) : (
              <div className="profile-photo-placeholder">
                <FiUser />
              </div>
            )}

            <button
              type="button"
              className="profile-camera-btn"
              onClick={openPhotoPicker}
              disabled={uploadingPhoto}
              title="Upload profile photo"
            >
              <FiCamera />
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/jpg,image/png,image/webp"
              onChange={handlePhotoUpload}
              style={{ display: "none" }}
            />
          </div>

<div className="profile-photo-actions">

  {/* CHANGE PHOTO */}
  <button
    type="button"
    className="profile-upload-btn profile-change-photo-btn"
    onClick={openPhotoPicker}
    disabled={uploadingPhoto}
  >
    <FiCamera />
    {uploadingPhoto ? "Uploading..." : "Change Photo"}
  </button>

  {/* DELETE PHOTO */}
  <button
    type="button"
    className="profile-upload-btn profile-delete-photo-btn"
    onClick={handleDeletePhoto}
    disabled={uploadingPhoto || !profilePhoto}
  >
    <FiTrash2 />
    {uploadingPhoto ? "Deleting..." : "Delete Photo"}
  </button>

  {/* VIEW PHOTO */}
  <button
    type="button"
    className="profile-upload-btn profile-view-photo-btn"
    onClick={() => {
      if (profilePhoto) {
        window.open(profilePhoto, "_blank", "noopener,noreferrer");
      }
    }}
    disabled={!profilePhoto}
  >
    <FiEye />
    View Photo
  </button>

</div>

          {photoError && <div className="profile-photo-error">{photoError}</div>}


          {/* ADDITIONAL PROFILE PHOTOS */}
          <div
            className="additional-profile-photos"
            style={{
              marginTop: 24,
              width: "100%",
              maxWidth: 520,
            }}
          >
            <h3 style={{ marginBottom: 6 }}>
              Additional Photos
            </h3>

            <p style={{ color: "#777", fontSize: 13, marginBottom: 16 }}>
              Add up to 3 more photos to your profile.
            </p>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                gap: 12,
              }}
            >
              {getAdditionalPhotos().map((photo, slot) => {
                const photoIndex = slot + 1;

                return (
                  <div
                    key={photoIndex}
                    style={{
                      minWidth: 0,
                      padding: 8,
                      border: "1px solid #e5e7eb",
                      borderRadius: 12,
                      background: "#fafafa",
                      textAlign: "center",
                    }}
                  >
                    <div
                      style={{
                        width: "100%",
                        aspectRatio: "1 / 1",
                        borderRadius: 9,
                        overflow: "hidden",
                        background: "#eee",
                        marginBottom: 9,
                      }}
                    >
                      {photo.url ? (
                        <img
                          src={photo.url}
                          alt={`Additional profile ${photoIndex}`}
                          style={{
                            width: "100%",
                            height: "100%",
                            objectFit: "cover",
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            height: "100%",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "#999",
                            fontSize: 25,
                          }}
                        >
                          <FiCamera />
                        </div>
                      )}
                    </div>

                    {photo.url ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <button
                          type="button"
                          className="profile-upload-btn profile-view-photo-btn"
                          style={{ fontSize: 12, padding: "7px 3px" }}
                          onClick={() =>
                            window.open(
                              photo.url,
                              "_blank",
                              "noopener,noreferrer"
                            )
                          }
                          disabled={uploadingAdditionalPhoto}
                        >
                          <FiEye /> View
                        </button>

                        <button
                          type="button"
                          className="profile-upload-btn profile-delete-photo-btn"
                          style={{ fontSize: 12, padding: "7px 3px" }}
                          onClick={() =>
                            handleDeleteAdditionalPhoto(photoIndex)
                          }
                          disabled={uploadingAdditionalPhoto}
                        >
                          <FiTrash2 /> Delete
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="profile-upload-btn profile-change-photo-btn"
                        style={{
                          fontSize: 12,
                          padding: "7px 3px",
                          width: "100%",
                        }}
                        onClick={() =>
                          additionalPhotoInputRefs.current[photoIndex]?.click()
                        }
                        disabled={
                          uploadingAdditionalPhoto ||
                          getPhotoArray(profile?.profile_photo_paths).length !== photoIndex
                        }
                      >
                        <FiUpload />
                        Add Photo
                      </button>
                    )}

                    <input
                      ref={(element) => {
                        additionalPhotoInputRefs.current[photoIndex] = element;
                      }}
                      type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp"
                      style={{ display: "none" }}
                      onChange={(event) =>
                        handleAdditionalPhotoUpload(event, photoIndex)
                      }
                      disabled={uploadingAdditionalPhoto}
                    />
                  </div>
                );
              })}
            </div>

            {uploadingAdditionalPhoto && (
              <p style={{ color: "#777", fontSize: 13, marginTop: 10 }}>
                Processing photo...
              </p>
            )}

            {additionalPhotoError && (
              <div className="profile-photo-error" style={{ marginTop: 10 }}>
                {additionalPhotoError}
              </div>
            )}
          </div>


          {/* INFO */}
          <div className="profile-hero-info">
            <div className="profile-name-row">
              <h1>{displayName}</h1>
              {profile?.email && (
                <span className="profile-email-badge">
                  <FiMail />
                  {t("verifiedAccount") || "Verified"}
                </span>
              )}
            </div>

            {locationText && (
              <p className="profile-location">
                <FiMapPin /> {locationText}
              </p>
            )}

            {profile?.age && (
              <p className="profile-age">
                {profile.age} {t("yearsOld") || "years old"}
              </p>
            )}

            <button
              type="button"
              className="profile-edit-btn"
              onClick={() => navigate("/member/profile/personal-information")}
            >
              <FiUser />
              {t("editProfile") || "Edit Profile"}
            </button>
          </div>

          {/* COMPLETION */}
          <div className="profile-completion">
            <div className="completion-top">
              <div>
                <span className="completion-label">
                  {t("profileCompletion") || "Profile Completion"}
                </span>
                <strong>{profileCompletion}%</strong>
              </div>
              {profileCompletion >= 100 && <FiCheckCircle />}
            </div>
            <div className="completion-bar">
              <div
                className="completion-progress"
                style={{ width: `${profileCompletion}%` }}
              />
            </div>
            <p>{getCompletionMessage()}</p>
          </div>
        </section>

        {/* SETTINGS LIST */}
        <section className="profile-settings-card">
          <div className="settings-heading">
            <span>{t("accountSettings") || "ACCOUNT SETTINGS"}</span>
            <h2>{t("manageAccount") || "Manage Your Account"}</h2>
            <p>{t("manageAccountDescription") || "Update your information and control your experience."}</p>
          </div>

          <div className="settings-list">
            {[
              { path: "/member/profile/personal-information", icon: <FiUser />, title: "Personal Information", desc: "Name, age, gender...", className: "personal" },
              { path: "/member/profile/dating-preferences", icon: <FiHeart />, title: "Dating Preferences", desc: "What you're looking for", className: "dating" },
              { path: "/member/profile/location-discovery", icon: <FiMapPin />, title: "Location & Discovery", desc: "Nearby and discovery settings", className: "location" },
              { path: "/member/profile/notifications", icon: <FiBell />, title: "Notifications", desc: "Control notifications", className: "notifications" },
              { path: "/member/profile/account-security", icon: <FiLock />, title: "Account & Security", desc: "Password and security", className: "security" },
              { path: "/member/profile/privacy", icon: <FiShield />, title: "Privacy", desc: "Profile visibility", className: "privacy" },
              { path: "/member/profile/app-preferences", icon: <FiSettings />, title: "App Preferences", desc: "Language and appearance", className: "preferences" },
              { path: "/member/profile/help-support", icon: <FiHelpCircle />, title: "Help & Support", desc: "Get help", className: "help" },
            ].map((item) => (
              <button
                key={item.path}
                type="button"
                className="settings-row"
                onClick={() => navigate(item.path)}
              >
                <div className={`settings-icon ${item.className}`}>{item.icon}</div>
                <div className="settings-content">
                  <h3>{item.title}</h3>
                  <p>{item.desc}</p>
                </div>
                <FiChevronRight className="settings-arrow" />
              </button>
            ))}
          </div>
        </section>

        {/* ACCOUNT ACTIONS */}
        <section className="profile-account-actions">
          <button
            type="button"
            className="profile-signout-btn"
            onClick={handleSignOut}
            disabled={signingOut}
          >
            <FiLogOut />
            {signingOut ? "Signing Out..." : "Sign Out"}
          </button>

          <button
            type="button"
            className="profile-delete-btn"
            onClick={() => navigate("/member/profile/account-security")}
          >
            <FiTrash2 />
            Delete Account
          </button>
        </section>

        <footer className="profile-footer">
          <div className="profile-footer-heart">❤️</div>
          <strong>UMUHUZA</strong>
          <p>Meaningful connections. Genuine people.</p>
        </footer>
      </main>
    </div>
  );
}

export default Profile;