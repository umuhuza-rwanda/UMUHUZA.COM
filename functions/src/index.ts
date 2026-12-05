
import {setGlobalOptions} from "firebase-functions";
import {onCall, HttpsError} from "firebase-functions/v2/https";
import {defineSecret} from "firebase-functions/params";
import {initializeApp} from "firebase-admin/app";
import {getFirestore, FieldValue} from "firebase-admin/firestore";
import {randomUUID} from "node:crypto";
import {S3Client, PutObjectCommand, HeadObjectCommand} from "@aws-sdk/client-s3";
import {getSignedUrl} from "@aws-sdk/s3-request-presigner";

setGlobalOptions({maxInstances: 10});

initializeApp();

const db = getFirestore();

const REGION = "africa-south1";

const generateReferralCode = (): string => {
  const characters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "UMUHUZA-";

  for (let i = 0; i < 6; i++) {
    code += characters[Math.floor(Math.random() * characters.length)];
  }

  return code;
};

const calculateAge = (dateOfBirth: string): number => {
  const birthDate = new Date(`${dateOfBirth}T00:00:00Z`);

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) ||
    Number.isNaN(birthDate.getTime()) ||
    birthDate.toISOString().slice(0, 10) !== dateOfBirth
  ) {
    throw new HttpsError("invalid-argument", "Invalid date of birth.");
  }

  const today = new Date();
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();

  const monthDifference = today.getUTCMonth() - birthDate.getUTCMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 &&
      today.getUTCDate() < birthDate.getUTCDate())
  ) {
    age--;
  }

  return age;
};



export const completeSignup = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const data = request.data as Record<string, unknown>;

    const firstName =
      typeof data.firstName === "string" ? data.firstName.trim() : "";

    const lastName =
      typeof data.lastName === "string" ? data.lastName.trim() : "";

    const dateOfBirth =
      typeof data.dateOfBirth === "string" ? data.dateOfBirth : "";

    const gender =
      typeof data.gender === "string" ? data.gender.trim() : "";

    const country =
      typeof data.country === "string" ? data.country.trim() : "";

    const city =
      typeof data.city === "string" ? data.city.trim() : "";

    const phoneCountryCode =
      typeof data.phoneCountryCode === "string" ?
        data.phoneCountryCode.trim() : "";

    const phoneNumber =
      typeof data.phoneNumber === "string" ? data.phoneNumber : "";

    const referredBy =
      typeof data.referredBy === "string" && data.referredBy.trim() ?
        data.referredBy.trim().toUpperCase() : null;

    if (
      !firstName ||
      !lastName ||
      !gender ||
      !country ||
      !city ||
      !phoneCountryCode ||
      !phoneNumber ||
      data.termsAccepted !== true
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Please provide all required signup information."
      );
    }

    if (!/^\+\d{1,4}$/.test(phoneCountryCode)) {
      throw new HttpsError("invalid-argument", "Invalid phone country code.");
    }

    const age = calculateAge(dateOfBirth);

    if (age < 18) {
      throw new HttpsError(
        "failed-precondition",
        "You must be at least 18 years old to join UMUHUZA."
      );
    }

    const cleanPhone = phoneNumber.replace(/\D/g, "").replace(/^0+/, "");

    if (!/^\d{4,14}$/.test(cleanPhone)) {
      throw new HttpsError("invalid-argument", "Invalid phone number.");
    }

    const fullPhone = `${phoneCountryCode}${cleanPhone}`;
    const normalizedFullPhone = fullPhone.replace(/\D/g, "");
    const normalizedNationalPhone = cleanPhone;

    if (normalizedFullPhone.length > 15) {
      throw new HttpsError("invalid-argument", "Invalid phone number.");
    }

    const fullName = `${firstName} ${lastName}`;

    const baseUsername = `${firstName}${lastName}`
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");

    const username = baseUsername || `umuhuza${uid.slice(0, 8)}`;

    const profileRef = db.collection("profiles").doc(uid);

    const fullPhoneRef = db
      .collection("phoneReservations")
      .doc(normalizedFullPhone);

    const nationalPhoneRef = db
      .collection("phoneNumberReservations")
      .doc(normalizedNationalPhone);

    const referredByRef = referredBy ?
      db.collection("referralCodeReservations").doc(referredBy) :
      null;

    let committedReferralCode: string | null = null;
    let completed = false;

    for (let attempt = 0; attempt < 5; attempt++) {
      const newReferralCode = generateReferralCode();

      const referralRef = db
        .collection("referralCodeReservations")
        .doc(newReferralCode);

      try {
        await db.runTransaction(async (transaction) => {
          const [
            profileSnapshot,
            fullPhoneSnapshot,
            nationalPhoneSnapshot,
            referralSnapshot,
            referredBySnapshot,
          ] = await Promise.all([
            transaction.get(profileRef),
            transaction.get(fullPhoneRef),
            transaction.get(nationalPhoneRef),
            transaction.get(referralRef),
            referredByRef ?
              transaction.get(referredByRef) :
              Promise.resolve(null),
          ]);

          if (profileSnapshot.exists) {
            throw new HttpsError(
              "already-exists",
              "This account profile already exists."
            );
          }

          if (fullPhoneSnapshot.exists || nationalPhoneSnapshot.exists) {
            throw new HttpsError(
              "already-exists",
              "This phone number is already registered."
            );
          }

          if (referralSnapshot.exists) {
            throw new Error("REFERRAL_CODE_TAKEN");
          }

          if (referredByRef && !referredBySnapshot?.exists) {
            throw new HttpsError(
              "not-found",
              "The referral code you entered is invalid."
            );
          }

          const now = FieldValue.serverTimestamp();

          transaction.create(fullPhoneRef, {
            uid,
            createdAt: now,
            source: "signup",
          });

          transaction.create(nationalPhoneRef, {
            uid,
            createdAt: now,
            source: "signup",
          });

          transaction.create(referralRef, {
            uid,
            referralCode: newReferralCode,
            createdAt: now,
          });

          transaction.create(profileRef, {
            full_name: fullName,
            username,
            bio: "",
            date_of_birth: dateOfBirth,
            gender,
            country,
            city,
            profile_photo_url: "",
            first_name: firstName,
            last_name: lastName,
            age,
            phone_country_code: phoneCountryCode,
            phone_number: cleanPhone,
            phone: fullPhone,
            phone_verified: false,

            referral_code: newReferralCode,
            referred_by: referredBy,
            referral_code_used: referredBy,
            referral_count: 0,
            successful_referrals: 0,
            referral_rewards: 0,
            referral_reward_level: 0,
            referral_special_reward: false,
            referral_reward_claimed: 0,
            claimed_rewards: {},

            signup_step: 1,
            account_completed: true,
            about_you_completed: false,
            profile_completed: false,
            can_send_interest: false,
            terms_accepted: true,

            created_at: now,
            updated_at: now,
          });
        });

        committedReferralCode = newReferralCode;
        completed = true;
        break;
      } catch (error) {
        if (
          error instanceof Error &&
          error.message === "REFERRAL_CODE_TAKEN"
        ) {
          continue;
        }

        throw error;
      }
    }

    if (!completed || !committedReferralCode) {
      throw new HttpsError(
        "internal",
        "Unable to generate a unique referral code. Please try again."
      );
    }

    return {
      success: true,
      referralCode: committedReferralCode,
    };
  }
);

export const completeAboutYou = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "Please sign in first."
      );
    }

    const uid = request.auth.uid;
    const data = request.data as Record<string, unknown>;

    const personalStatus =
      typeof data.personalStatus === "string" ?
        data.personalStatus : "";

    const lookingForGender =
      typeof data.lookingForGender === "string" ?
        data.lookingForGender : "";

    const relationGoal =
      typeof data.relationGoal === "string" ?
        data.relationGoal : "";

    const validStatuses = [
      "single",
      "divorced",
      "widowed",
      "separated",
    ];

    const validLookingFor = [
      "men",
      "women",
      "men-and-women",
    ];

    const validGoals = [
      "marriage",
      "serious-relationship",
      "friendship",
      "getting-to-know",
    ];

    if (!validStatuses.includes(personalStatus)) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid personal status."
      );
    }

    if (!validLookingFor.includes(lookingForGender)) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid preference selection."
      );
    }

    if (!validGoals.includes(relationGoal)) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid relationship goal."
      );
    }

    const profileRef = db.collection("profiles").doc(uid);
    const profileSnapshot = await profileRef.get();

    if (!profileSnapshot.exists) {
      throw new HttpsError(
        "not-found",
        "Your profile could not be found."
      );
    }

    await profileRef.update({
      personal_status: personalStatus,
      looking_for_gender: lookingForGender,
      relation_goal: relationGoal,
      about_you_completed: true,
      updated_at: FieldValue.serverTimestamp(),
    });

    return {success: true};
  }
);

// =====================================================
// R2 PROFILE PHOTO UPLOAD
// =====================================================

const R2_ACCOUNT_ID = defineSecret("R2_ACCOUNT_ID");
const R2_ACCESS_KEY_ID = defineSecret("R2_ACCESS_KEY_ID");
const R2_SECRET_ACCESS_KEY = defineSecret("R2_SECRET_ACCESS_KEY");

const R2_BUCKET = "umuhuza-public";
const R2_PUBLIC_URL = "https://media.umuhuza.online";
const MAX_PROFILE_PHOTO_SIZE = 20 * 1024 * 1024;

export const createProfilePhotoUploadUrl = onCall(
  {
    region: REGION,
    secrets: [
      R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY,
    ],
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "Please sign in first."
      );
    }

    const data = request.data as Record<string, unknown>;

    const category = data.category;
    const role = data.role;
    const contentType = data.contentType;
    const fileSize = data.fileSize;
    const index = data.index;

    if (category !== "profile") {
      throw new HttpsError(
        "invalid-argument",
        "Invalid upload category."
      );
    }

    if (
      role !== "main" &&
      role !== "additional" &&
      role !== "thumb"
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid photo role."
      );
    }

    if (contentType !== "image/jpeg") {
      throw new HttpsError(
        "invalid-argument",
        "Only JPEG photos are accepted."
      );
    }

    if (
      typeof fileSize !== "number" ||
      !Number.isInteger(fileSize) ||
      fileSize <= 0 ||
      fileSize > MAX_PROFILE_PHOTO_SIZE
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid photo file size."
      );
    }

    if (
      typeof index !== "number" ||
      !Number.isInteger(index) ||
      index < 0 ||
      index > 3
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid photo index."
      );
    }

    if (
      (role === "main" && index !== 0) ||
      (role === "thumb" && index !== 0) ||
      (role === "additional" && index === 0)
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Photo role and index do not match."
      );
    }

    const uid = request.auth.uid;

    const s3 = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID.value()}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID.value(),
        secretAccessKey: R2_SECRET_ACCESS_KEY.value(),
      },
      forcePathStyle: true,
    });

    const objectKey =
      `profiles/${uid}/${role}/${randomUUID()}.jpg`;

    try {
      const command = new PutObjectCommand({
        Bucket: R2_BUCKET,
        Key: objectKey,
        ContentType: "image/jpeg",
      });

      const uploadUrl = await getSignedUrl(
        s3,
        command,
        {expiresIn: 300}
      );

      return {
        uploadUrl,
        objectKey,
      };
    } catch (error) {
      console.error("R2 upload URL generation failed:", error);

      throw new HttpsError(
        "internal",
        "Unable to prepare your photo upload. Please try again."
      );
    }
  }
);

// =====================================================
// COMPLETE PROFILE SETUP
// =====================================================

export const completeProfileSetup = onCall(
  {
    region: REGION,
    secrets: [
      R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY,
    ],
  },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "Please sign in first."
      );
    }

    const uid = request.auth.uid;
    const data = request.data as Record<string, unknown>;

    const r2 = new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID.value()}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: R2_ACCESS_KEY_ID.value(),
        secretAccessKey: R2_SECRET_ACCESS_KEY.value(),
      },
      forcePathStyle: true,
    });

    const validInterests = [
      "Love",
      "Music",
      "Travel",
      "Sports",
      "Reading",
      "Movies",
      "Cooking",
      "Nature",
      "Dancing",
      "Fitness",
      "Faith",
      "Art",
    ];

    const interests = data.interests;
    const photoUrls = data.photoUrls;
    const photoPaths = data.photoPaths;
    const profilePhotoUrl = data.profilePhotoUrl;
    const profilePhotoThumbUrl = data.profilePhotoThumbUrl;

    if (
      !Array.isArray(interests) ||
      interests.length === 0 ||
      interests.length > validInterests.length ||
      !interests.every(
        (interest: unknown) =>
          typeof interest === "string" &&
          validInterests.includes(interest)
      ) ||
      new Set(interests).size !== interests.length
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Please select valid interests."
      );
    }

    if (
      !Array.isArray(photoPaths) ||
      !Array.isArray(photoUrls) ||
      photoPaths.length < 1 ||
      photoPaths.length > 4 ||
      photoPaths.length !== photoUrls.length ||
      !photoPaths.every(
        (path: unknown) => typeof path === "string"
      ) ||
      !photoUrls.every(
        (url: unknown) => typeof url === "string"
      )
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid profile photo information."
      );
    }

    const expectedPrefix = `profiles/${uid}/`;

    for (let i = 0; i < photoPaths.length; i++) {
      const path = photoPaths[i] as string;
      const url = photoUrls[i] as string;

      const expectedRole = i === 0 ? "main" : "additional";

      const validPathPattern =
        /^profiles\/[A-Za-z0-9_-]+\/(main|additional)\/[0-9a-f-]{36}\.jpg$/;

      if (
        !path.startsWith(expectedPrefix) ||
        !validPathPattern.test(path) ||
        !path.startsWith(`${expectedPrefix}${expectedRole}/`)
      ) {
        throw new HttpsError(
          "invalid-argument",
          "A profile photo path is invalid."
        );
      }

      const expectedUrl =
        `${R2_PUBLIC_URL}/` +
        path.split("/").map(encodeURIComponent).join("/");

      if (url !== expectedUrl) {
        throw new HttpsError(
          "invalid-argument",
          "A profile photo URL is invalid."
        );
      }
    }

    if (new Set(photoPaths).size !== photoPaths.length) {
      throw new HttpsError(
        "invalid-argument",
        "Duplicate profile photo paths are not allowed."
      );
    }

    const mainPhotoUrl = photoUrls[0] as string;

    if (
      typeof profilePhotoUrl !== "string" ||
      profilePhotoUrl !== mainPhotoUrl
    ) {
      throw new HttpsError(
        "invalid-argument",
        "The main profile photo is invalid."
      );
    }

    const thumbPrefix =
      `${R2_PUBLIC_URL}/profiles/${uid}/thumb/`;

    const validThumb =
      profilePhotoThumbUrl === mainPhotoUrl ||
      (
        typeof profilePhotoThumbUrl === "string" &&
        profilePhotoThumbUrl.startsWith(thumbPrefix) &&
        /^[0-9a-f-]{36}\.jpg$/.test(
          profilePhotoThumbUrl.slice(thumbPrefix.length)
        )
      );

    if (!validThumb) {
      throw new HttpsError(
        "invalid-argument",
        "The profile thumbnail is invalid."
      );
    }

    // Verify every uploaded profile photo exists in R2.
    const verifyR2Photo = async (objectKey: string) => {
      try {
        const result = await r2.send(
          new HeadObjectCommand({
            Bucket: R2_BUCKET,
            Key: objectKey,
          })
        );

        if (
          typeof result.ContentLength !== "number" ||
          result.ContentLength <= 0 ||
          result.ContentLength > MAX_PROFILE_PHOTO_SIZE ||
          result.ContentType !== "image/jpeg"
        ) {
          throw new Error("Invalid uploaded photo metadata.");
        }
      } catch (error) {
        console.error("R2 profile photo verification failed:", error);

        throw new HttpsError(
          "failed-precondition",
          "A profile photo could not be verified. Please try uploading it again."
        );
      }
    };

    for (const path of photoPaths as string[]) {
      await verifyR2Photo(path);
    }

    // Verify the separate thumbnail when one was uploaded.
    if (profilePhotoThumbUrl !== mainPhotoUrl) {
      const thumbFilename =
        (profilePhotoThumbUrl as string).slice(thumbPrefix.length);

      const thumbObjectKey =
        `profiles/${uid}/thumb/${thumbFilename}`;

      await verifyR2Photo(thumbObjectKey);
    }
    const profileRef = db.collection("profiles").doc(uid);
    const profileSnapshot = await profileRef.get();

    if (!profileSnapshot.exists) {
      throw new HttpsError(
        "not-found",
        "Your profile could not be found."
      );
    }

    await profileRef.update({
      interests,
      profile_photo_url: profilePhotoUrl,
      profile_photo_thumb_url: profilePhotoThumbUrl,
      profile_photos: photoUrls,
      profile_photo_paths: photoPaths,
      profile_photo_count: photoPaths.length,
      profile_completed: true,
      updated_at: FieldValue.serverTimestamp(),
    });

    return {success: true};
  }
);


// =====================================================
// MEMBER HOME: LOAD CURRENT PROFILE AND PUBLIC MEMBERS
// =====================================================

export const getMemberHomeData = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "Please sign in first."
      );
    }

    const uid = request.auth.uid;

    const currentProfileSnapshot = await db
      .collection("profiles")
      .doc(uid)
      .get();

    if (!currentProfileSnapshot.exists) {
      throw new HttpsError(
        "not-found",
        "Your profile could not be found."
      );
    }

    const currentUserProfile = {
      ...currentProfileSnapshot.data(),
      id: uid,
    };

    // Only these fields may be returned for other members.
    // Never expose email, phone, date of birth, or referral data.
    const publicFields = [
      "full_name",
      "username",
      "first_name",
      "last_name",
      "age",
      "gender",
      "country",
      "city",
      "location",
      "bio",
      "profile_photo_url",
      "profile_photo_thumb_url",
      "profile_photo",
      "profilePhoto",
      "photo_url",
      "photoURL",
      "avatar",
      "image",
      "profile_photos",
      "looking_for_gender",
      "lookingForGender",
      "living_country",
      "livingCountry",
      "current_country",
      "currentCountry",
      "residence_country",
      "residenceCountry",
      "nationality",
      "country_of_origin",
      "countryOfOrigin",
      "origin_country",
      "originCountry",
      "home_country",
      "homeCountry",
      "verified",
      "is_verified",
      "isVerified",
      "online",
      "newMember",
      "new_member",
      "created_at",
      "createdAt",
    ] as const;

    const membersSnapshot = await db
      .collection("profiles")
      .where("profile_completed", "==", true)
      .limit(1000)
      .get();

    const members = membersSnapshot.docs
      .filter((memberDoc) => memberDoc.id !== uid)
      .map((memberDoc) => {
        const data = memberDoc.data();

        const publicProfile: Record<string, unknown> = {
          id: memberDoc.id,
        };

        for (const field of publicFields) {
          if (data[field] !== undefined) {
            publicProfile[field] = data[field];
          }
        }

        return publicProfile;
      });

    return {
      currentUserProfile,
      members,
    };
  }
);



export const getNotifications = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;

    const snapshot = await db
      .collection("notifications")
      .where("user_id", "==", uid)
      .get();


const rows: Array<Record<string, any> & {id: string}> =
      snapshot.docs.map((doc) => ({
        ...doc.data(),
        id: doc.id,
      }));

    rows.sort((a, b) => {
      const aTime = a.created_at?.toMillis?.() ?? 0;
      const bTime = b.created_at?.toMillis?.() ?? 0;
      return bTime - aTime;
    });

    const senderIds = [
      ...new Set(
        rows
          .map((notification) =>
            notification.related_user_id ||
            notification.from_user_id ||
            notification.fromUserId ||
            null
          )
          .filter((id): id is string => typeof id === "string" && id.length > 0)
      ),
    ];

    const profileMap: Record<string, Record<string, unknown>> = {};

    for (let i = 0; i < senderIds.length; i += 100) {
      const chunk = senderIds.slice(i, i + 100);

      const profiles = await db.getAll(
        ...chunk.map((id) => db.collection("profiles").doc(id))
      );

      for (const profile of profiles) {
        if (profile.exists) {
          profileMap[profile.id] = profile.data() ?? {};
        }
      }
    }

    return {
      notifications: rows.map((notification) => {
        const relatedUserId =
          notification.related_user_id ||
          notification.from_user_id ||
          notification.fromUserId ||
          null;

        const profile = relatedUserId
          ? profileMap[relatedUserId]
          : null;

        const createdAt = notification.created_at;

        return {
          ...notification,
          related_user_id: relatedUserId,
          sender_name:
            profile?.full_name ||
            notification.sender_name ||
            notification.from_user_name ||
            notification.fromUserName ||
            "Member",
          sender_photo:
            profile?.profile_photo_url ||
            notification.sender_photo ||
            notification.from_user_photo ||
            notification.fromUserPhoto ||
            "",
          is_read:
            typeof notification.is_read === "boolean"
              ? notification.is_read
              : Boolean(notification.read),
          created_at:
            createdAt?.toDate?.().toISOString?.() ??
            createdAt ??
            null,
        };
      }),
    };
  }
);

export const markNotificationRead = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const notificationId = request.data?.notificationId;

    if (
      typeof notificationId !== "string" ||
      !notificationId.trim()
    ) {
      throw new HttpsError("invalid-argument", "Invalid notification ID.");
    }

    const notificationRef = db
      .collection("notifications")
      .doc(notificationId);

    const notification = await notificationRef.get();

    if (!notification.exists) {
      throw new HttpsError("not-found", "Notification not found.");
    }

    if (notification.data()?.user_id !== request.auth.uid) {
      throw new HttpsError("permission-denied", "Not your notification.");
    }

    await notificationRef.update({is_read: true});

    return {success: true};
  }
);

export const markAllNotificationsRead = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const snapshot = await db
      .collection("notifications")
      .where("user_id", "==", request.auth.uid)
      .where("is_read", "==", false)
      .get();

    for (let i = 0; i < snapshot.docs.length; i += 450) {
      const batch = db.batch();

      snapshot.docs.slice(i, i + 450).forEach((doc) => {
        batch.update(doc.ref, {is_read: true});
      });

      await batch.commit();
    }

    return {success: true, updated: snapshot.size};
  }
);



export const acceptInterestFromNotification = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const notificationId = request.data?.notificationId;
    const acceptedTitle = request.data?.acceptedTitle;
    const acceptedMessageTemplate = request.data?.acceptedMessageTemplate;

    if (
      typeof notificationId !== "string" ||
      !notificationId.trim() ||
      typeof acceptedTitle !== "string" ||
      typeof acceptedMessageTemplate !== "string"
    ) {
      throw new HttpsError(
        "invalid-argument",
        "Invalid interest acceptance details."
      );
    }

    const notificationRef = db
      .collection("notifications")
      .doc(notificationId);

    const profileRef = db.collection("profiles").doc(uid);

    const acceptedNotificationRef = db
      .collection("notifications")
      .doc(`interest_accepted_${notificationId}`);

    return db.runTransaction(async (transaction) => {
      const notificationSnapshot = await transaction.get(notificationRef);

      if (!notificationSnapshot.exists) {
        throw new HttpsError("not-found", "Notification not found.");
      }

      const notification = notificationSnapshot.data()!;

      if (notification.user_id !== uid) {
        throw new HttpsError(
          "permission-denied",
          "Not your notification."
        );
      }

      if (
        notification.type !== "interest" &&
        notification.type !== "interest_accepted"
      ) {
        throw new HttpsError(
          "failed-precondition",
          "This notification cannot be accepted."
        );
      }

      const otherUserId =
        notification.related_user_id ||
        notification.from_user_id ||
        notification.fromUserId;

      if (typeof otherUserId !== "string" || !otherUserId) {
        throw new HttpsError(
          "failed-precondition",
          "Unable to identify the other member."
        );
      }

      if (otherUserId === uid) {
        throw new HttpsError(
          "failed-precondition",
          "You cannot accept your own interest."
        );
      }

      const interestQuery = db
        .collection("interests")
        .where("senderId", "==", otherUserId)
        .where("receiverId", "==", uid);

      const [
        interestSnapshot,
        profileSnapshot,
        acceptedNotificationSnapshot,
      ] = await Promise.all([
        transaction.get(interestQuery),
        transaction.get(profileRef),
        transaction.get(acceptedNotificationRef),
      ]);

      if (interestSnapshot.empty) {
        throw new HttpsError(
          "failed-precondition",
          "The matching interest could not be found."
        );
      }

      const interests = interestSnapshot.docs;
      const hasPendingInterest = interests.some(
        (doc) => doc.data().status === "pending"
      );
      const alreadyConnected = interests.some(
        (doc) => doc.data().status === "connected"
      );

      if (!hasPendingInterest && !alreadyConnected) {
        throw new HttpsError(
          "failed-precondition",
          "This interest is no longer pending."
        );
      }

      const myName =
        profileSnapshot.data()?.full_name ||
        "Member";

      const acceptedMessage = acceptedMessageTemplate.replace(
        "{name}",
        myName
      );

      const now = FieldValue.serverTimestamp();

      transaction.update(notificationRef, {
        is_read: true,
        type: "interest_accepted",
        title: acceptedTitle,
        message: acceptedMessage,
      });

      for (const interestDoc of interests) {
        if (interestDoc.data().status === "pending") {
          transaction.update(interestDoc.ref, {
            status: "connected",
            respondedAt: now,
          });
        }
      }

      if (!acceptedNotificationSnapshot.exists) {
        transaction.set(acceptedNotificationRef, {
          user_id: otherUserId,
          type: "interest_accepted",
          title: "Interest accepted ❤️",
          message: `${myName} accepted your interest ❤️`,
          related_user_id: uid,
          related_conversation_id: null,
          is_read: false,
          created_at: now,
        });
      }

      return {
        success: true,
        otherUserId,
        alreadyAccepted: alreadyConnected,
      };
    });
  }
);


// =====================================================
// CREATE MEMBER NOTIFICATION
// =====================================================

export const createMemberNotification = onCall(
  { region: REGION },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError(
        "unauthenticated",
        "You must be signed in."
      );
    }

    const uid = request.auth.uid;
    const { recipientId, type } = request.data || {};

    if (
      typeof recipientId !== "string" ||
      !recipientId.trim()
    ) {
      throw new HttpsError(
        "invalid-argument",
        "A valid recipient is required."
      );
    }

    if (recipientId === uid) {
      throw new HttpsError(
        "failed-precondition",
        "You cannot notify yourself."
      );
    }

       if (
  type !== "like" &&
  type !== "match" &&
  type !== "interest"
) {
      throw new HttpsError(
        "invalid-argument",
        "Unsupported notification type."
      );
    }

    const senderProfileRef = db.collection("profiles").doc(uid);
    const recipientProfileRef = db.collection("profiles").doc(recipientId);

    const [senderProfile, recipientProfile] = await Promise.all([
      senderProfileRef.get(),
      recipientProfileRef.get(),
    ]);

    if (!senderProfile.exists || !recipientProfile.exists) {
      throw new HttpsError(
        "not-found",
        "The member profile could not be found."
      );
    }


if (type === "interest") {
  const interestQuery = db
    .collection("interests")
    .where("senderId", "==", uid)
    .where("receiverId", "==", recipientId)
    .where("status", "==", "pending")
    .limit(1);

  const interestSnapshot = await interestQuery.get();

  if (interestSnapshot.empty) {
    throw new HttpsError(
      "failed-precondition",
      "The interest could not be verified."
    );
  }
} else {
  const outgoingLikeQuery = db
    .collection("likes")
    .where("likerId", "==", uid)
    .where("likedId", "==", recipientId)
    .limit(1);

  const outgoingLike = await outgoingLikeQuery.get();

  if (outgoingLike.empty) {
    throw new HttpsError(
      "failed-precondition",
      "The like could not be verified."
    );
  }

  if (type === "match") {
    const incomingLikeQuery = db
      .collection("likes")
      .where("likerId", "==", recipientId)
      .where("likedId", "==", uid)
      .limit(1);

    const incomingLike = await incomingLikeQuery.get();

    if (incomingLike.empty) {
      throw new HttpsError(
        "failed-precondition",
        "The reciprocal like could not be verified."
      );
    }
  }
}


    const senderName =
      senderProfile.data()?.full_name || "UMUHUZA Member";


const title =
  type === "match"
    ? "It's a Match! ❤️"
    : type === "interest"
      ? "New Interest 💕"
      : "Someone liked you ❤️";

const message =
  type === "match"
    ? "You have a new match"
    : type === "interest"
      ? `${senderName} is interested in you`
      : `${senderName} liked your profile.`;


    const notificationRef = db
      .collection("notifications")
      .doc(randomUUID());

    await notificationRef.set({
      user_id: recipientId,
      type,
      title,
      message,
      related_user_id: uid,
      related_conversation_id: null,
      is_read: false,
      created_at: FieldValue.serverTimestamp(),
    });

    return {
      success: true,
      notificationId: notificationRef.id,
    };
  }
);


export const sendMemberInterest = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const recipientId = request.data?.recipientId;

    if (
      typeof recipientId !== "string" ||
      !recipientId.trim() ||
      recipientId === uid
    ) {
      throw new HttpsError("invalid-argument", "Invalid recipient.");
    }

    const senderProfileRef = db.collection("profiles").doc(uid);
    const recipientProfileRef = db.collection("profiles").doc(recipientId);

    const interestQuery = db
      .collection("interests")
      .where("senderId", "==", uid)
      .where("receiverId", "==", recipientId);

    const interestRef = db.collection("interests").doc(randomUUID());
    const notificationRef = db.collection("notifications").doc(randomUUID());

    return db.runTransaction(async (transaction) => {
      const [
        senderProfile,
        recipientProfile,
        existingInterests,
      ] = await Promise.all([
        transaction.get(senderProfileRef),
        transaction.get(recipientProfileRef),
        transaction.get(interestQuery),
      ]);

      if (!senderProfile.exists || !recipientProfile.exists) {
        throw new HttpsError("not-found", "Member profile not found.");
      }

      if (!existingInterests.empty) {
        return {
          success: true,
          alreadyExists: true,
        };
      }

      const senderName =
        senderProfile.data()?.full_name || "UMUHUZA Member";

      transaction.set(interestRef, {
        senderId: uid,
        receiverId: recipientId,
        status: "pending",
        createdAt: FieldValue.serverTimestamp(),
      });

      transaction.set(notificationRef, {
        user_id: recipientId,
        type: "interest",
        title: "New Interest 💕",
        message: `${senderName} is interested in you`,
        related_user_id: uid,
        related_conversation_id: null,
        is_read: false,
        created_at: FieldValue.serverTimestamp(),
      });

      return {
        success: true,
        alreadyExists: false,
        interestId: interestRef.id,
        notificationId: notificationRef.id,
      };
    });
  }
);


export const getMemberInterestStatus = onCall(
  {region: REGION},
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const recipientId = request.data?.recipientId;

    if (
      typeof recipientId !== "string" ||
      !recipientId.trim() ||
      recipientId === uid
    ) {
      throw new HttpsError("invalid-argument", "Invalid recipient.");
    }

    const snapshot = await db
      .collection("interests")
      .where("senderId", "==", uid)
      .where("receiverId", "==", recipientId)
      .limit(1)
      .get();

    return {
      interestSent: !snapshot.empty,
    };
  }
);







export const toggleMemberLike = onCall(
  { region: REGION },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const { recipientId, action } = request.data || {};

    if (
      typeof recipientId !== "string" ||
      !recipientId.trim() ||
      recipientId === uid
    ) {
      throw new HttpsError("invalid-argument", "Invalid recipient.");
    }

    if (action !== "like" && action !== "unlike") {
      throw new HttpsError("invalid-argument", "Invalid like action.");
    }

    const senderProfileRef = db.collection("profiles").doc(uid);
    const recipientProfileRef = db.collection("profiles").doc(recipientId);

    const outgoingQuery = db
      .collection("likes")
      .where("likerId", "==", uid)
      .where("likedId", "==", recipientId);

    const incomingQuery = db
      .collection("likes")
      .where("likerId", "==", recipientId)
      .where("likedId", "==", uid);

    const likeNotificationRef = db
      .collection("notifications")
      .doc(randomUUID());

    const matchNotificationRef = db
      .collection("notifications")
      .doc(randomUUID());

    return db.runTransaction(async (transaction) => {
      const [
        senderProfile,
        recipientProfile,
        outgoingLikes,
        incomingLikes,
      ] = await Promise.all([
        transaction.get(senderProfileRef),
        transaction.get(recipientProfileRef),
        transaction.get(outgoingQuery),
        transaction.get(incomingQuery),
      ]);

      if (!senderProfile.exists || !recipientProfile.exists) {
        throw new HttpsError("not-found", "Member profile not found.");
      }

      if (action === "unlike") {
        outgoingLikes.docs.forEach((likeDoc) => {
          transaction.delete(likeDoc.ref);
        });

        return {
          success: true,
          liked: false,
          matched: false,
        };
      }

      if (!outgoingLikes.empty) {
        return {
          success: true,
          liked: true,
          alreadyLiked: true,
          matched: !incomingLikes.empty,
        };
      }

      const senderName =
        senderProfile.data()?.full_name || "UMUHUZA Member";

      const matched = !incomingLikes.empty;

      const newLikeRef = db.collection("likes").doc(randomUUID());

      transaction.set(newLikeRef, {
        likerId: uid,
        likedId: recipientId,
        createdAt: FieldValue.serverTimestamp(),
      });

      transaction.set(likeNotificationRef, {
        user_id: recipientId,
        type: "like",
        title: "Someone liked you ❤️",
        message: `${senderName} liked your profile.`,
        related_user_id: uid,
        related_conversation_id: null,
        is_read: false,
        created_at: FieldValue.serverTimestamp(),
      });

      if (matched) {
        transaction.set(matchNotificationRef, {
          user_id: recipientId,
          type: "match",
          title: "It's a Match! ❤️",
          message: "You have a new match",
          related_user_id: uid,
          related_conversation_id: null,
          is_read: false,
          created_at: FieldValue.serverTimestamp(),
        });
      }

      return {
        success: true,
        liked: true,
        alreadyLiked: false,
        matched,
      };
    });
  }
);
// Returns whether the authenticated member has liked another member.
export const getMemberLikeStatus = onCall(
  { region: REGION },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;
    const { recipientId } = request.data || {};

    if (
      typeof recipientId !== "string" ||
      !recipientId.trim() ||
      recipientId === uid
    ) {
      throw new HttpsError("invalid-argument", "Invalid recipient.");
    }

    const likesSnapshot = await db
      .collection("likes")
      .where("likerId", "==", uid)
      .where("likedId", "==", recipientId)
      .limit(1)
      .get();

    return {
      liked: !likesSnapshot.empty,
    };
  }
);

// Returns the IDs of members liked by the authenticated member.
export const getMyLikedMembers = onCall(
  { region: REGION },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;

    const likesSnapshot = await db
      .collection("likes")
      .where("likerId", "==", uid)
      .get();

    const likedIds = likesSnapshot.docs
      .map((likeDoc) => likeDoc.data().likedId)
      .filter((likedId) => typeof likedId === "string" && likedId.length > 0);

    return { likedIds };
  }
);


// Returns outgoing, incoming, and mutual likes for the authenticated member.
export const getMemberLikesOverview = onCall(
  { region: REGION },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Please sign in first.");
    }

    const uid = request.auth.uid;

    const [outgoingSnapshot, incomingSnapshot] = await Promise.all([
      db.collection("likes")
        .where("likerId", "==", uid)
        .get(),

      db.collection("likes")
        .where("likedId", "==", uid)
        .get(),
    ]);

    const likedByMeIds = outgoingSnapshot.docs
      .map((doc) => doc.data().likedId)
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    const likedMeIds = incomingSnapshot.docs
      .map((doc) => doc.data().likerId)
      .filter((id): id is string => typeof id === "string" && id.length > 0);

    const likedByMeSet = new Set(likedByMeIds);

    const mutualIds = [...new Set(
      likedMeIds.filter((id) => likedByMeSet.has(id))
    )];

    return {
      likedByMeIds,
      likedMeIds,
      mutualIds,
      likesReceivedCount: likedMeIds.length,
      matchesCount: mutualIds.length,
    };
  }
);