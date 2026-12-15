import { RiMenLine, RiUserLine, RiWomenLine } from "@remixicon/react";
import type { RemixiconComponentType } from "@remixicon/react";

const genderByName: Record<string, "female" | "male"> = {
  "Asha Menon": "female", "Anitha K": "female", "Devika Mehta": "female", "Ekta Pattanaik": "female", "Himani Bhargava Tapadiya": "female", "Kavya Joshi": "female", "Meera Iyer": "female", "Meera Sethi": "female", "Neha Iyer": "female", "Sana Kapoor": "female", "Sana Thomas": "female", "Sneha Mahajan": "female", "Swetha Chintada": "female", "Vennapusa Hemavathi": "female", "Shiwali Singh": "female",
  "Abdul Khader Syed": "male", "Arjun Pillai": "male", "Gangaram Sumanth Reddy": "male", "Imran Qureshi": "male", "Mohammad Abrar": "male", "Naman Thapliyal": "male", "Omar Nair": "male", "Prajjwal Negi": "male", "Rahul Deshmukh": "male", "Rahul Qureshi": "male", "Samit Ali": "male", "Shakshay Gupta": "male", "Vivek Rawat": "male",
};

const genderByKnownFirstName: Record<string, "female" | "male"> = {
  abdul: "male", anitha: "female", anita: "female", arjun: "male", arun: "male", asha: "female", bhavna: "female", devika: "female", ekta: "female", gangaram: "male", himani: "female", imran: "male", lakshmi: "female", leela: "female", meera: "female", mohammad: "male", neha: "female", praveen: "male", rahul: "male", ritika: "female", ravi: "male", sana: "female", shakshay: "male", shiwali: "female", sneha: "female", sreeja: "female", suresh: "male", swetha: "female", vijaya: "female", vivek: "male",
};

export function genderForPerson(name: string): "female" | "male" | undefined {
  return genderByName[name] ?? genderByKnownFirstName[name.trim().split(/\s+/)[0]?.toLocaleLowerCase("en") ?? ""];
}

export function personPortraitFor(name: string): string {
  const normalizedName = name.trim().toLocaleLowerCase("en");
  if (normalizedName === "gangaram sumanth reddy") return "/images/customer-profile-sumanth.png";
  const gender = genderForPerson(name);
  if (!gender) return "/images/customer-profile-3d.png";
  const firstName = name.trim().split(/\s+/)[0]?.toLocaleLowerCase("en") ?? "";
  if (gender === "female") {
    if (["asha", "himani", "meera"].includes(firstName)) return "/images/customer-profile-female-1.png";
    if (["sana", "ekta", "neha"].includes(firstName)) return "/images/customer-profile-female-2.png";
    if (["swetha", "shiwali"].includes(firstName)) return "/images/customer-profile-female-3.png";
    return "/images/customer-profile-female-4.png";
  }
  if (["mohammad", "gangaram", "imran"].includes(firstName)) return "/images/customer-profile-male.png";
  if (["shakshay", "rahul"].includes(firstName)) return "/images/customer-profile-male-2.png";
  return "/images/customer-profile-male-3.png";
}

export function personIconFor(name: string): RemixiconComponentType {
  const gender = genderForPerson(name);
  if (gender === "female") return RiWomenLine;
  if (gender === "male") return RiMenLine;
  return RiUserLine;
}
