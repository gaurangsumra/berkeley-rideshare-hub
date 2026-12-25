/** An event from the Haas Campus Groups calendar (see netlify/shared/haas-feed.ts). */
export interface HaasEvent {
  uid: string;
  title: string;
  startDate: string;
  endDate: string;
  /** null when Campus Groups hides it behind its own sign-in */
  location: string | null;
  description: string;
  url: string;
}

/** One line on the Events page, whichever source it came from. */
export interface UpcomingEvent {
  key: string;
  title: string;
  startDate: string;
  place: string | null;
  description: string;
  href: string;
  rides: number;
  openSeats: number;
  /** The signed-in user already has a ride to it */
  going: boolean;
}
