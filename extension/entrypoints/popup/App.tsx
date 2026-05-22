import { PopupStatus } from "../../components/PopupStatus";
import "./App.css";

export default function App() {
  return (
    <div className="w-72 min-h-[200px] bg-cloud">
      <div className="bg-midnight px-4 py-4">
        <h1 className="font-display text-[20px] font-extrabold tracking-tight text-white">
          property<span className="text-mango">scout</span>
        </h1>
        <p className="mt-0.5 font-body text-[11px] font-medium text-mist">
          Score listings. Find your spot.
        </p>
      </div>
      <div className="px-4 py-4">
        <PopupStatus />
      </div>
    </div>
  );
}
