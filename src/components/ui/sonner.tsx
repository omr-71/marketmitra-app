import { Toaster as Sonner } from "sonner";
import { IosAlertCircle, IosCheckCircle, IosInfoCircle } from "@/components/navigation/IosIcons";

type ToasterProps = React.ComponentProps<typeof Sonner>;

/**
 * Globally styled Sonner host matching the exact sleek Schemes iOS frosted capsule pill
 * (`height: 36px`, `border-radius: 999px`, white frosted Light / charcoal frosted Dark,
 * emerald circular check icon) so 100% of `toast.*()` calls app-wide share one look.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      position="top-center"
      visibleToasts={1}
      duration={2000}
      offset="max(12px, env(safe-area-inset-top, 0px))"
      className="mm-sonner-host"
      icons={{
        success: <IosCheckCircle className="mm-ios-toast-icon" />,
        info: <IosInfoCircle className="mm-ios-toast-icon" />,
        error: <IosAlertCircle className="mm-ios-toast-icon" />,
        loading: <span className="mm-ios-toast-spinner" aria-hidden="true" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast: "mm-ios-toast-sonner",
          title: "mm-ios-toast-label",
          icon: "mm-ios-toast-icon-slot",
          description: "hidden",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
