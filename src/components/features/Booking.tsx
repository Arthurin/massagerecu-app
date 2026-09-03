"use client";

import { getCalApi } from "@calcom/embed-react";
import { useEffect } from "react";

type BookingProps = {
  namespace: string;
  calLink: string;
  label: string;
};

export default function Booking({ namespace, calLink, label }: BookingProps) {
  useEffect(() => {
    (async function () {
      const cal = await getCalApi({ namespace });
      cal("ui", {
        theme: "light",
        hideEventTypeDetails: false,
        layout: "month_view",
      });
    })();
  }, [namespace]);

  return (
    <button
      type="button"
      className="booking-button"
      data-cal-namespace={namespace}
      data-cal-link={calLink}
      data-cal-config='{"layout":"month_view","useSlotsViewOnSmallScreen":"true","theme":"light"}'
    >
      {label}
    </button>
  );
}
