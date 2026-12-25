const TO_MY_RIDES = ["payment_amount_entered", "payment_reminder", "attendance_survey", "attendance_survey_reminder"];

/** Where a notice leads when it is opened. Null: there is nothing to open. */
export function noticePath({ type, ride_id }: { type: string; ride_id: string | null }): string | null {
  if (type === "venmo_required") return "/profile";
  if (TO_MY_RIDES.includes(type)) return "/my-rides";
  if (!ride_id) return null;
  return type === "new_message" ? `/rides/${ride_id}?openChat=true` : `/rides/${ride_id}`;
}
