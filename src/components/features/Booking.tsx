import { getCalApi } from "@calcom/embed-react";
import { useEffect } from "react";
export default function Booking() {
  useEffect(() => {
    (async function () {
      const cal = await getCalApi({ namespace: "1h" });
      cal("floatingButton", {
        calLink: "massagerecu/1h",
        config: {
          layout: "month_view",
          useSlotsViewOnSmallScreen: "true",
          theme: "light",
        },
        buttonText: "Massage de 1h",
        hideButtonIcon: false,
        buttonPosition: "bottom-left",
        buttonColor: "#9b5445",
      });
      cal("ui", {
        theme: "light",
        hideEventTypeDetails: false,
        layout: "month_view",
      });
    })();
  }, []);
}
