import { supabase } from "./supabase";

/**
 * Checks the signed-in user's membership interaction permission.
 * The database determines eligibility and launch enforcement.
 */
export async function checkMyMembershipAccess() {
  const {
    data,
    error,
  } = await supabase.rpc("get_my_membership_access");

  if (error) {
    console.error("Membership access check failed:", error);
    throw error;
  }

  return data === true;
}
