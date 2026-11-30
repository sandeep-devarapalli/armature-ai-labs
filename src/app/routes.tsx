import { Navigate, type RouteObject } from "react-router-dom";
import { lazy, type ReactNode } from "react";
import { OpeningSoonPage, ReleaseGate, RouteFailurePage } from "../components/OpeningSoonPage";
import { Shell } from "../components/Shell";
import { PageMetadata } from "../components/PageMetadata";
import { AdminRoute, MemberRoute, StaffRoute } from "../components/RouteGuard";
import { HomePage } from "../pages/HomePage";
import {
  basicOnboardingAvailable,
  componentRequestsAvailable,
  publicBookingsAvailable, rentalCheckoutAvailable,
  equipmentPageAvailable,
  memberPlatformAvailable,
  venturePassAvailable,
} from "../config/release";

const WhitePaperPage = lazy(() => import("../pages/WhitePaperPage").then(module => ({ default: module.WhitePaperPage })));
const HackathonsPage = lazy(() => import("../pages/HackathonPages").then(module => ({ default: module.HackathonsPage })));
const HackathonPage = lazy(() => import("../pages/HackathonPages").then(module => ({ default: module.HackathonPage })));
const ResourceFeedbackPage = lazy(() => import("../pages/ResourceFeedbackPage").then(module => ({ default: module.ResourceFeedbackPage })));
const ResourceFeedbackAdminPage = lazy(() => import("../pages/ResourceFeedbackPage").then(module => ({ default: module.ResourceFeedbackAdminPage })));

const VenturePassPage = lazy(() => import("../pages/PassPages").then(module => ({ default: module.VenturePassPage })));
const GoldenPassPage = lazy(() => import("../pages/PassPages").then(module => ({ default: module.GoldenPassPage })));
const PassStaffPage = lazy(() => import("../pages/PassPages").then(module => ({ default: module.PassStaffPage })));
const MyBookingsPage = lazy(() => import("../pages/BookLabPage").then(module => ({ default: module.MyBookingsPage })));
const BookLabPage = lazy(() => import("../pages/BookLabPage"));
const EquipmentRentalPage = lazy(() => import("../pages/EquipmentRentalPage"));
const OnboardingPage = lazy(() => import("../pages/OnboardingPage").then((module) => ({ default: module.OnboardingPage })));
const ProjectsPage = lazy(() => import("../pages/ProjectsPage").then((module) => ({ default: module.ProjectsPage })));
const BrandingPage = lazy(() => import("../pages/BrandingPage").then((module) => ({ default: module.BrandingPage })));
const StudioPage = lazy(() => import("../pages/StudioPage").then((module) => ({ default: module.StudioPage })));
const PrivacyPage = lazy(() => import("../pages/PrivacyPage").then((module) => ({ default: module.PrivacyPage })));
const ContactPage = lazy(() => import("../pages/LegalPages").then((module) => ({ default: module.ContactPage })));
const TermsPage = lazy(() => import("../pages/LegalPages").then((module) => ({ default: module.TermsPage })));
const RefundPolicyPage = lazy(() => import("../pages/LegalPages").then((module) => ({ default: module.RefundPolicyPage })));
const ShippingPolicyPage = lazy(() => import("../pages/LegalPages").then((module) => ({ default: module.ShippingPolicyPage })));
const AboutPage = lazy(() => import("../pages/AboutPages").then((module) => ({ default: module.AboutPage })));
const TeamPage = lazy(() => import("../pages/AboutPages").then((module) => ({ default: module.TeamPage })));
const BlogIndexPage = lazy(() => import("../pages/BlogPages").then((module) => ({ default: module.BlogIndexPage })));
const BlogArticlePage = lazy(() => import("../pages/BlogPages").then((module) => ({ default: module.BlogArticlePage })));
const ElectrofluidicMusclesPage = lazy(() => import("../pages/ElectrofluidicMusclesPage").then((module) => ({ default: module.ElectrofluidicMusclesPage })));
const BuildingVisionPage = lazy(() => import("../pages/BuildingVisionPage").then((module) => ({ default: module.BuildingVisionPage })));
const EcosystemPage = lazy(() => import("../pages/EcosystemPage").then((module) => ({ default: module.EcosystemPage })));
const EcosystemAdminPage = lazy(() => import("../pages/EcosystemAdminPage").then((module) => ({ default: module.EcosystemAdminPage })));
const KioskPage = lazy(() => import("../pages/KioskPage").then((module) => ({ default: module.KioskPage })));
const FinancialsPage = lazy(() => import("../pages/PlanningPages").then((module) => ({ default: module.FinancialsPage })));
const ComponentsPage = lazy(() => import("../pages/ComponentsPages").then((module) => ({ default: module.ComponentsPage })));
const ComponentDetailPage = lazy(() => import("../pages/ComponentsPages").then((module) => ({ default: module.ComponentDetailPage })));
const PublicComponentRequestPage = lazy(() => import("../pages/InventoryPages").then((module) => ({ default: module.PublicComponentRequestPage })));
const EquipmentWishlistPage = lazy(() => import("../pages/EquipmentWishlistPage").then(module => ({ default: module.EquipmentWishlistPage })));
const AdminDiscountsPage = lazy(() => import("../pages/AdminDiscountsPage").then(module => ({ default: module.AdminDiscountsPage })));
const AdminEquipmentPage = lazy(() => import("../pages/AdminEquipmentPage").then((module) => ({ default: module.AdminEquipmentPage })));
const AdminEquipmentWishlistPage = lazy(() => import("../pages/EquipmentWishlistPage").then(module => ({ default: module.AdminEquipmentWishlistPage })));
const ComponentRequestsPage = lazy(() => import("../pages/InventoryPages").then((module) => ({ default: module.ComponentRequestsPage })));
const InventoryPage = lazy(() => import("../pages/InventoryPages").then((module) => ({ default: module.InventoryPage })));
const AdminComponentsPage = lazy(() => import("../pages/InventoryPages").then((module) => ({ default: module.AdminComponentsPage })));
const AdminInventoryPage = lazy(() => import("../pages/InventoryPages").then((module) => ({ default: module.AdminInventoryPage })));
const AdminComponentRequestsPage = lazy(() => import("../pages/InventoryPages").then((module) => ({ default: module.AdminComponentRequestsPage })));
const AdminCabinetsPage = lazy(() => import("../pages/InventoryPages").then((module) => ({ default: module.AdminCabinetsPage })));
const MakerDeskPage = lazy(() => import("../pages/MakerDeskPages").then((module) => ({ default: module.MakerDeskPage })));
const LockersPage = lazy(() => import("../pages/MakerDeskPages").then((module) => ({ default: module.LockersPage })));
const ConsumablesPage = lazy(() => import("../pages/MakerDeskPages").then((module) => ({ default: module.ConsumablesPage })));
const ToolkitsPage = lazy(() => import("../pages/MakerDeskPages").then((module) => ({ default: module.ToolkitsPage })));
const AdminMakerServicesPage = lazy(() => import("../pages/MakerDeskPages").then((module) => ({ default: module.AdminMakerServicesPage })));
const EquipmentPage = lazy(() => import("../pages/PublicPages").then((module) => ({ default: module.EquipmentPage })));
const ServicesPage = lazy(() => import("../pages/PublicPages").then((module) => ({ default: module.ServicesPage })));
const JoinPage = lazy(() => import("../pages/PublicPages").then((module) => ({ default: module.JoinPage })));
const NotFoundPage = lazy(() => import("../pages/PublicPages").then((module) => ({ default: module.NotFoundPage })));
const AuthPage = lazy(() => import("../pages/AuthPages").then((module) => ({ default: module.AuthPage })));
const AuthCallbackPage = lazy(() => import("../pages/AuthPages").then((module) => ({ default: module.AuthCallbackPage })));
const MembersPage = lazy(() => import("../pages/PeopleGalleryPage").then((module) => ({ default: module.MembersDirectoryPage })));
const PublicMemberPage = lazy(() => import("../pages/PeopleGalleryPage").then((module) => ({ default: module.PublicDirectoryProfilePage })));
const DirectoryProfileSettingsPage = lazy(() => import("../pages/PeopleGalleryPage").then(module => ({ default: module.DirectoryProfileSettingsPage })));
const DashboardPage = lazy(() => import("../pages/MemberPages").then((module) => ({ default: module.DashboardPage })));
const ProfilePage = lazy(() => import("../pages/MemberPages").then((module) => ({ default: module.ProfilePage })));
const BookPage = lazy(() => import("../pages/MemberPages").then((module) => ({ default: module.BookPage })));
const ResourceBookingPage = lazy(() => import("../pages/MemberPages").then((module) => ({ default: module.ResourceBookingPage })));
const BookingsPage = lazy(() => import("../pages/MemberPages").then((module) => ({ default: module.BookingsPage })));
const BookingDetailPage = lazy(() => import("../pages/MemberPages").then((module) => ({ default: module.BookingDetailPage })));
const CheckInPage = lazy(() => import("../pages/MemberPages").then((module) => ({ default: module.CheckInPage })));
const AdminMembersPage = lazy(() => import("../pages/AdminPages").then((module) => ({ default: module.AdminMembersPage })));
const MemberManagementPage = lazy(() => import("../pages/MemberManagementPage").then((module) => ({ default: module.MemberManagementPage })));
const AdminResourcesPage = lazy(() => import("../pages/AdminPages").then((module) => ({ default: module.AdminResourcesPage })));
const AdminBookingsPage = lazy(() => import("../pages/AdminPages").then((module) => ({ default: module.AdminBookingsPage })));
const AdminAttendancePage = lazy(() => import("../pages/AdminPages").then((module) => ({ default: module.AdminAttendancePage })));
const AdminIntegrationsPage = lazy(() => import("../pages/AdminPages").then((module) => ({ default: module.AdminIntegrationsPage })));

const protectedPage = (page: ReactNode) => (
  <MemberRoute>{page}</MemberRoute>
);
const staffPage = (page: ReactNode) => (
  <MemberRoute><StaffRoute>{page}</StaffRoute></MemberRoute>
);
const adminPage = (page: ReactNode) => (
  <MemberRoute><AdminRoute>{page}</AdminRoute></MemberRoute>
);
const memberFeature = (page: ReactNode) => (
  <ReleaseGate enabled={memberPlatformAvailable}>{page}</ReleaseGate>
);
const componentRequestFeature = (page: ReactNode) => (
  <ReleaseGate enabled={componentRequestsAvailable}>{page}</ReleaseGate>
);
const memberComponentRequestFeature = (page: ReactNode) => (
  <ReleaseGate enabled={memberPlatformAvailable && componentRequestsAvailable}>
    {page}
  </ReleaseGate>
);

const onboardingLocalRoutes: RouteObject[] = [];
if (import.meta.env.DEV && import.meta.env.VITE_DEMO_MODE === "true") {
  const OnboardingLocalPage = lazy(() => import("../pages/OnboardingLocalPage").then((module) => ({ default: module.OnboardingLocalPage })));
  onboardingLocalRoutes.push({ path: "/onboarding-local", element: <OnboardingLocalPage /> });
}

const TalentDirectory = lazy(() => import("../features/talent/directory").then(module => ({ default: module.TalentDirectory })));

export const routes: RouteObject[] = [
  {
    element: <Shell />,
    errorElement: (
      <Shell>
        <RouteFailurePage />
      </Shell>
    ),
    children: [
      { path: "/talent-network", handle: { module: "src/features/talent/directory.tsx" }, element: <TalentDirectory /> },
      { path: "/", element: <HomePage /> },
      { path: "/privacy", element: <PrivacyPage />, handle: { module: "src/pages/PrivacyPage.tsx" } },
      { path: "/contact", element: <ContactPage />, handle: { module: "src/pages/LegalPages.tsx" } },
      { path: "/terms", element: <TermsPage />, handle: { module: "src/pages/LegalPages.tsx" } },
      { path: "/refund-policy", element: <RefundPolicyPage />, handle: { module: "src/pages/LegalPages.tsx" } },
      { path: "/shipping-policy", element: <ShippingPolicyPage />, handle: { module: "src/pages/LegalPages.tsx" } },
      { path: "/about", element: <AboutPage />, handle: { module: "src/pages/AboutPages.tsx" } },
      { path: "/team", element: <TeamPage />, handle: { module: "src/pages/AboutPages.tsx" } },
      { path: "/equipment", element: equipmentPageAvailable ? <EquipmentPage /> : <Navigate to="/" replace /> },
      { path: "/membership", element: <Navigate to="/join" replace /> },
      { path: "/services", element: <ServicesPage /> },
      { path: "/projects", element: <ProjectsPage /> },
      { path: "/branding", element: <BrandingPage />, handle: { module: "src/pages/BrandingPage.tsx" } },
      { path: "/studio", element: <StudioPage />, handle: { module: "src/pages/StudioPage.tsx" } },
      { path: "/resources", element: <WhitePaperPage />, handle: { module: "src/pages/WhitePaperPage.tsx" } },
      { path: "/resources/white-paper", element: <WhitePaperPage />, handle: { module: "src/pages/WhitePaperPage.tsx" } },
      { path: "/resources/white-paper/robotic-actuators", element: <WhitePaperPage />, handle: { module: "src/pages/WhitePaperPage.tsx" } },
      { path: "/resources/hackathons", element: <HackathonsPage />, handle: { module: "src/pages/HackathonPages.tsx" } },
      { path: "/resources/hackathons/humanoid-challenge-2026", element: <HackathonPage />, handle: { module: "src/pages/HackathonPages.tsx" } },
      { path: "/resources/white-paper/robotic-actuators/feedback", element: <ResourceFeedbackPage />, handle: { module: "src/pages/ResourceFeedbackPage.tsx" } },
      { path: "/admin/resource-feedback", element: <ResourceFeedbackAdminPage /> },
      { path: "/blog", element: <BlogIndexPage />, handle: { module: "src/pages/BlogPages.tsx" } },
      { path: "/blog/model-hardware-standard", element: <BlogArticlePage />, handle: { module: "src/pages/BlogPages.tsx" } },
      { path: "/projects/electrofluidic-fiber-muscles", element: <ElectrofluidicMusclesPage /> },
      { path: "/building-vision", element: <BuildingVisionPage />, handle: { module: "src/pages/BuildingVisionPage.tsx" } },
      { path: "/ecosystem", element: <EcosystemPage />, handle: { module: "src/pages/EcosystemPage.tsx" } },
      { path: "/financials", element: memberFeature(adminPage(<FinancialsPage />)) },
      { path: "/components", element: <ComponentsPage /> },
      { path: "/components/wishlist", element: <EquipmentWishlistPage /> },
      { path: "/admin/equipment-wishlist", element: <AdminEquipmentWishlistPage /> },
      { path: "/admin/discounts", element: <ReleaseGate enabled={basicOnboardingAvailable}><AdminDiscountsPage /></ReleaseGate> },
      { path: "/admin/equipment", element: <ReleaseGate enabled={basicOnboardingAvailable}><AdminEquipmentPage /></ReleaseGate> },
      { path: "/components/request", element: componentRequestFeature(<PublicComponentRequestPage />) },
      { path: "/components/:slug", element: <ComponentDetailPage /> },
      { path: "/maker-desk", element: <MakerDeskPage /> },
      { path: "/join", element: <JoinPage /> },
      { path: "/booking-beta", element: <Navigate to="/bookings/" replace /> },
      { path: "/members", element: <MembersPage />, handle: { module: "src/pages/PeopleGalleryPage.tsx" } },
      { path: "/directory-profile", element: <DirectoryProfileSettingsPage /> },
      { path: "/members/:handle", element: <PublicMemberPage /> },
      { path: "/onboarding", element: <ReleaseGate enabled={basicOnboardingAvailable}><OnboardingPage /></ReleaseGate> },
      { path: "/auth", element: <ReleaseGate enabled={memberPlatformAvailable || basicOnboardingAvailable}><AuthPage /></ReleaseGate> },
      { path: "/auth/callback", element: <ReleaseGate enabled={memberPlatformAvailable || basicOnboardingAvailable}><AuthCallbackPage /></ReleaseGate> },
      { path: "/dashboard", element: memberFeature(protectedPage(<DashboardPage />)) },
      { path: "/profile", element: memberFeature(protectedPage(<ProfilePage />)) },
      { path: "/book", element: memberFeature(protectedPage(<BookPage />)) },
      { path: "/book/:resource", element: memberFeature(protectedPage(<ResourceBookingPage />)) },
      { path: "/bookings/rentals", element: <Navigate to={rentalCheckoutAvailable ? "/bookings?item=cabin" : "/bookings"} replace /> },
      { path: "/venture-partner-pass", element: <ReleaseGate enabled={venturePassAvailable}><VenturePassPage /></ReleaseGate>, handle: { module: "src/pages/PassPages.tsx" } },
      { path: "/golden-pass", element: <ReleaseGate enabled={basicOnboardingAvailable}><GoldenPassPage /></ReleaseGate>, handle: { module: "src/pages/PassPages.tsx" } },
      { path: "/admin/passes", element: <ReleaseGate enabled={basicOnboardingAvailable}><PassStaffPage /></ReleaseGate> },
      { path: "/admin/booking-management", element: <ReleaseGate enabled={basicOnboardingAvailable}><PassStaffPage bookingManagement /></ReleaseGate> },
      { path: "/my-bookings/:quoteId?", element: <MyBookingsPage /> },
      { path: "/bookings", element: publicBookingsAvailable ? <BookLabPage /> : memberFeature(protectedPage(<BookingsPage />)), handle: { module: "src/pages/BookLabPage.tsx" } },
      ...(rentalCheckoutAvailable ? [{ path: "/bookings/equipment", element: <EquipmentRentalPage /> }, { path: "/bookings/equipment/:code", element: <EquipmentRentalPage /> }] : []),
      { path: "/bookings/:id", element: memberFeature(protectedPage(<BookingDetailPage />)) },
      { path: "/check-in", element: memberFeature(protectedPage(<CheckInPage />)) },
      { path: "/component-requests", element: memberComponentRequestFeature(protectedPage(<ComponentRequestsPage />)) },
      { path: "/inventory", element: memberFeature(protectedPage(<InventoryPage />)) },
      { path: "/lockers", element: memberFeature(protectedPage(<LockersPage />)) },
      { path: "/consumables", element: memberFeature(protectedPage(<ConsumablesPage />)) },
      { path: "/toolkits", element: memberFeature(protectedPage(<ToolkitsPage />)) },
      { path: "/admin", element: <ReleaseGate enabled={basicOnboardingAvailable || memberPlatformAvailable}><Navigate to="/admin/members" replace /></ReleaseGate> },
      { path: "/admin/members", element: basicOnboardingAvailable ? <MemberManagementPage /> : memberFeature(staffPage(<AdminMembersPage />)) },
      { path: "/admin/ecosystem", element: <AdminRoute><EcosystemAdminPage /></AdminRoute> },
      { path: "/admin/resources", element: memberFeature(staffPage(<AdminResourcesPage />)) },
      { path: "/admin/bookings", element: memberFeature(staffPage(<AdminBookingsPage />)) },
      { path: "/admin/attendance", element: memberFeature(staffPage(<AdminAttendancePage />)) },
      { path: "/admin/integrations", element: memberFeature(staffPage(<AdminIntegrationsPage />)) },
      { path: "/admin/components", element: memberFeature(staffPage(<AdminComponentsPage />)) },
      { path: "/admin/inventory", element: memberFeature(staffPage(<AdminInventoryPage />)) },
      { path: "/admin/component-requests", element: memberComponentRequestFeature(staffPage(<AdminComponentRequestsPage />)) },
      { path: "/admin/cabinets", element: memberFeature(staffPage(<AdminCabinetsPage />)) },
      { path: "/admin/maker-services", element: memberFeature(staffPage(<AdminMakerServicesPage />)) },
      ...onboardingLocalRoutes,
      { path: "*", element: <NotFoundPage /> }
    ]
  },
  {
    path: "/kiosk",
    errorElement: (
      <Shell>
        <RouteFailurePage />
      </Shell>
    ),
    element: memberPlatformAvailable
      ? <><PageMetadata /><KioskPage /></>
      : <Shell><OpeningSoonPage /></Shell>
  }
];
