CREATE UNIQUE INDEX "appointments_active_doctor_schedule_key"
ON "appointments" ("doctorId", "scheduleId")
WHERE "status" <> 'CANCELED'::"AppointmentStatus";
