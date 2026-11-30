import { createContext, useContext } from "react";
import type { Me } from "./api";

export const MeContext = createContext<Me>({ username: "", is_admin: false });
export const useMe = () => useContext(MeContext);
