import { Router } from "express";
import { userControllers } from "./user.controller";
import { validateRequest } from "../../shared/validateRequest";
import {
    createAdminZodSchema,
    createDoctorZodSchema,
    updateMyProfileZodSchema,
} from "./user.validation";
import { checkAuth } from "../../middleware/checkAuth";
import { Role } from "../../generated/prisma/enums";
import { profilePhotoUpload } from "../../config/multer.config";

export const UserRoutes = Router()

UserRoutes.post("/create-doctor", validateRequest(createDoctorZodSchema), userControllers.createDoctor)

UserRoutes.post(
    "/create-admin",
    checkAuth(Role.SUPER_ADMIN),
    validateRequest(createAdminZodSchema),
    userControllers.createAdmin,
)

UserRoutes.patch(
    "/me/profile",
    checkAuth(Role.PATIENT, Role.DOCTOR, Role.ADMIN, Role.SUPER_ADMIN),
    profilePhotoUpload.single("profilePhoto"),
    validateRequest(updateMyProfileZodSchema),
    userControllers.updateMyProfile,
)

