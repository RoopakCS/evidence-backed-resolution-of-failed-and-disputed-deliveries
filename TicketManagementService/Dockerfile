FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copy project files and restore dependencies
COPY ["TicketManagementService/TicketManagementService.csproj", "TicketManagementService/"]
COPY ["Contracts/Contracts.csproj", "Contracts/"]
COPY ["Docket.Security/Docket.Security.csproj", "Docket.Security/"]
RUN dotnet restore "TicketManagementService/TicketManagementService.csproj"

# Copy source code and publish
COPY ["TicketManagementService/", "TicketManagementService/"]
COPY ["Contracts/", "Contracts/"]
COPY ["Docket.Security/", "Docket.Security/"]
WORKDIR "/src/TicketManagementService"
RUN dotnet publish "TicketManagementService.csproj" -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
EXPOSE 8080

ENV ASPNETCORE_URLS=http://+:8080

COPY --from=build /app/publish .
ENTRYPOINT ["dotnet", "TicketManagementService.dll"]
