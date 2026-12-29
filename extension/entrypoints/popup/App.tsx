import { PopupStatus } from "../../components/PopupStatus";
import { CompareListings } from "../../components/CompareListings";
import "./App.css";

export default function App() {
  return (
    <div className="w-96 min-h-[200px] space-y-4 p-4">
      <PopupStatus />
      <CompareListings />
    </div>
  );
}
