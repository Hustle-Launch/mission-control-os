import { describe, expect, test } from "bun:test";
import { PLANS } from "../convex/lib/plans";
import {
  clampClientPortalUsers,
  clampStaffSeats,
  DEFAULT_STAFF_SEATS,
  ESTIMATOR_SALES_EMAIL,
  initialStaffSeatsForPlan,
  MAX_CLIENT_PORTAL_USERS_INPUT,
  MAX_STAFF_SEATS_INPUT,
  recommendAgencyPlan,
  sliderPositionToStaffSeats,
  STAFF_SLIDER_MAX,
  staffSeatsToSliderPosition,
} from "../src/lib/plan-estimator";

describe("Agency Seat & Plan Estimator (strict plans.ts parity)", () => {
  test("recommends exact tier across all staff seat boundaries (1, 3, 4, 15, 16, 100, 101, 250)", () => {
    const s1 = recommendAgencyPlan(1, 10);
    expect(s1.planId).toBe("starter");
    expect(s1.monthlyPrice).toBe(PLANS.starter.priceMonthly);
    expect(s1.includedStaffSeats).toBe(3);
    expect(s1.headroomSeats).toBe(2);
    expect(s1.exceedsEnterpriseSeats).toBe(false);
    expect(s1.effectivePerSeatMonthly).toBe(99);

    const s3 = recommendAgencyPlan(3, 10);
    expect(s3.planId).toBe("starter");
    expect(s3.monthlyPrice).toBe(99);
    expect(s3.headroomSeats).toBe(0);
    expect(s3.exceedsEnterpriseSeats).toBe(false);

    const s4 = recommendAgencyPlan(4, 20);
    expect(s4.planId).toBe("pro");
    expect(s4.monthlyPrice).toBe(PLANS.pro.priceMonthly);
    expect(s4.includedStaffSeats).toBe(15);
    expect(s4.headroomSeats).toBe(11);
    expect(s4.exceedsEnterpriseSeats).toBe(false);

    const s15 = recommendAgencyPlan(15, 50);
    expect(s15.planId).toBe("pro");
    expect(s15.monthlyPrice).toBe(299);
    expect(s15.headroomSeats).toBe(0);
    expect(s15.exceedsEnterpriseSeats).toBe(false);

    const s16 = recommendAgencyPlan(16, 40);
    expect(s16.planId).toBe("enterprise");
    expect(s16.monthlyPrice).toBe(PLANS.enterprise.priceMonthly);
    expect(s16.includedStaffSeats).toBe(100);
    expect(s16.headroomSeats).toBe(84);
    expect(s16.exceedsEnterpriseSeats).toBe(false);

    const s100 = recommendAgencyPlan(100, 200);
    expect(s100.planId).toBe("enterprise");
    expect(s100.monthlyPrice).toBe(699);
    expect(s100.headroomSeats).toBe(0);
    expect(s100.exceedsEnterpriseSeats).toBe(false);

    const s101 = recommendAgencyPlan(101, 200);
    expect(s101.planId).toBe("enterprise");
    expect(s101.monthlyPrice).toBe(699);
    expect(s101.includedStaffSeats).toBe(100);
    expect(s101.headroomSeats).toBe(0);
    expect(s101.exceedsEnterpriseSeats).toBe(true);
    expect(s101.extraSeatsNeeded).toBe(1);
    expect(s101.effectivePerSeatMonthly).toBeNull();
    expect(s101.salesEmail).toBe(ESTIMATOR_SALES_EMAIL);

    const s250 = recommendAgencyPlan(250, 300);
    expect(s250.planId).toBe("enterprise");
    expect(s250.exceedsEnterpriseSeats).toBe(true);
    expect(s250.extraSeatsNeeded).toBe(150);
    expect(s250.effectivePerSeatMonthly).toBeNull();
    expect(s250.totalPeopleCovered).toBe(550);
  });

  test("external Client Portal users NEVER bump recommended tier or monthly price", () => {
    for (const portalUsers of [0, 1, 10, 50, 200, 500, 1000]) {
      const starterRec = recommendAgencyPlan(2, portalUsers);
      expect(starterRec.planId).toBe("starter");
      expect(starterRec.monthlyPrice).toBe(PLANS.starter.priceMonthly);
      expect(starterRec.clientPortalUsers).toBe(portalUsers);
      expect(starterRec.totalPeopleCovered).toBe(2 + portalUsers);

      const proRec = recommendAgencyPlan(10, portalUsers);
      expect(proRec.planId).toBe("pro");
      expect(proRec.monthlyPrice).toBe(PLANS.pro.priceMonthly);
    }
  });

  test("clamps invalid, negative, non-finite, float, and out-of-range inputs safely", () => {
    expect(clampStaffSeats(0)).toBe(1);
    expect(clampStaffSeats(-5)).toBe(1);
    expect(clampStaffSeats(Number.NaN)).toBe(1);
    expect(clampStaffSeats(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampStaffSeats(Number.NEGATIVE_INFINITY)).toBe(1);
    expect(clampStaffSeats("bad")).toBe(1);
    expect(clampStaffSeats(3.2)).toBe(3);
    expect(clampStaffSeats(3.5)).toBe(4);
    expect(clampStaffSeats(9999)).toBe(MAX_STAFF_SEATS_INPUT);

    expect(recommendAgencyPlan(3.5, 10).planId).toBe("pro");
    expect(recommendAgencyPlan(3.2, 10).planId).toBe("starter");
    expect(recommendAgencyPlan(-10, -5)).toMatchObject({
      staffSeats: 1,
      clientPortalUsers: 0,
      planId: "starter",
    });

    expect(clampClientPortalUsers(-1)).toBe(0);
    expect(clampClientPortalUsers(Number.NaN)).toBe(1);
    expect(clampClientPortalUsers(Number.POSITIVE_INFINITY)).toBe(1);
    expect(clampClientPortalUsers(5000)).toBe(MAX_CLIENT_PORTAL_USERS_INPUT);
  });

  test("initialStaffSeatsForPlan is deterministic and SSR-safe", () => {
    expect(initialStaffSeatsForPlan("starter")).toBe(3);
    expect(initialStaffSeatsForPlan("pro")).toBe(DEFAULT_STAFF_SEATS);
    expect(initialStaffSeatsForPlan("enterprise")).toBe(25);
    expect(initialStaffSeatsForPlan(null)).toBe(DEFAULT_STAFF_SEATS);
    expect(initialStaffSeatsForPlan(undefined)).toBe(DEFAULT_STAFF_SEATS);
  });

  test("piecewise slider mapping is monotonic and covers all 4 plan zones", () => {
    let prev = 0;
    const seenZones = new Set<string>();
    for (let pos = 0; pos <= STAFF_SLIDER_MAX; pos++) {
      const seats = sliderPositionToStaffSeats(pos);
      expect(seats).toBeGreaterThanOrEqual(prev);
      prev = seats;
      const rec = recommendAgencyPlan(seats, 20);
      seenZones.add(rec.exceedsEnterpriseSeats ? "enterprise_custom" : rec.planId);
    }
    expect(seenZones).toEqual(new Set(["starter", "pro", "enterprise", "enterprise_custom"]));

    // Boundary positions map back into expected zones
    expect(sliderPositionToStaffSeats(staffSeatsToSliderPosition(1))).toBe(1);
    expect(sliderPositionToStaffSeats(staffSeatsToSliderPosition(3))).toBe(3);
    expect(recommendAgencyPlan(sliderPositionToStaffSeats(staffSeatsToSliderPosition(4)), 10).planId).toBe(
      "pro",
    );
    expect(recommendAgencyPlan(sliderPositionToStaffSeats(staffSeatsToSliderPosition(15)), 10).planId).toBe(
      "pro",
    );
    expect(recommendAgencyPlan(sliderPositionToStaffSeats(staffSeatsToSliderPosition(16)), 10).planId).toBe(
      "enterprise",
    );
    expect(
      recommendAgencyPlan(sliderPositionToStaffSeats(staffSeatsToSliderPosition(101)), 10)
        .exceedsEnterpriseSeats,
    ).toBe(true);
  });
});
