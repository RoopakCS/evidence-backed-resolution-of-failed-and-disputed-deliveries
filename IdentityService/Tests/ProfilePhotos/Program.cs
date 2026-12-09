using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Docket.Security.Extensions;
using Docket.Security.Storage;
using IdentityService.Data;
using IdentityService.Middleware;
using IdentityService.Models;
using IdentityService.Models.Enums;
using IdentityService.ProfilePhotos;
using IdentityService.Repositories.Implementations;
using IdentityService.Repositories.Interfaces;
using IdentityService.Services.Implementations;
using IdentityService.Services.Interfaces;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;
using MySqlConnector;
using System.Threading.RateLimiting;

var png=Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3ioAAAAASUVORK5CYII=");
var checks=0;
void Check(bool condition,string name){if(!condition)throw new Exception("FAILED "+name);Console.WriteLine("PASS "+name);checks++;}
if(args.Contains("--cloudinary")){
 var directory=new DirectoryInfo(AppContext.BaseDirectory);
 while(directory!=null&&!File.Exists(Path.Combine(directory.FullName,"IdentityService.csproj")))directory=directory.Parent;
 if(directory==null)throw new Exception("Identity configuration directory was not found");
 DotNetEnv.Env.NoClobber().Load(Path.Combine(directory.FullName,".env"));
 DotNetEnv.Env.NoClobber().Load(Path.Combine(directory.Parent!.FullName,".env"));
 string Setting(string key)=>Environment.GetEnvironmentVariable("EvidenceStorage__"+key)??"";
 var settings=Options.Create(new EvidenceStorageSettings{CloudName=Setting("CloudName"),ApiKey=Setting("ApiKey"),ApiSecret=Setting("ApiSecret"),Folder=Setting("Folder")});
 using var client=new HttpClient();var store=new PrivateProfilePhotos(client,settings);var key=store.ObjectKey(Guid.NewGuid(),Guid.NewGuid().ToString("N"));
 try{
  using var stream=new MemoryStream(png);var file=new FormFile(stream,0,png.Length,"photo","synthetic.png");
  await store.UploadAsync(key,file,"image/png",default);var downloaded=await store.ReadAsync(key,"image/png",default);
  Check(downloaded.AsSpan(0,8).SequenceEqual(png.AsSpan(0,8)),"real authenticated Cloudinary profile photo upload and private download");
  foreach(var type in new[]{"upload","authenticated"}){using var response=await client.GetAsync($"https://res.cloudinary.com/{settings.Value.CloudName}/image/{type}/{key}.png");Check(!response.IsSuccessStatusCode,"unsigned permanent "+type+" URL is denied");}
 }finally{await store.DeleteAsync(key);Console.WriteLine("PASS synthetic profile image removed from Cloudinary");}
 return;
}
var password=Environment.GetEnvironmentVariable("DOCKET_TEST_MYSQL_PASSWORD")??throw new Exception("Provide isolated test database credentials privately.");
var database="docket_profile_photo_test_"+Guid.NewGuid().ToString("N")[..16];
string Connection(string name)=>new MySqlConnectionStringBuilder{Server="127.0.0.1",Port=3308,UserID="root",Password=password,Database=name}.ConnectionString;
async Task Schema(bool create){
 if(!System.Text.RegularExpressions.Regex.IsMatch(database,"^docket_profile_photo_test_[a-f0-9]{16}$"))throw new Exception("Unsafe test schema name");
 await using var connection=new MySqlConnection(Connection(""));await connection.OpenAsync();
 using var cmd=new MySqlCommand($"{(create?"CREATE":"DROP")} DATABASE IF {(create?"NOT ":"")}EXISTS `{database}`",connection);await cmd.ExecuteNonQueryAsync();
}
var options=new DbContextOptionsBuilder<IdentityDbContext>().UseMySql(Connection(database),new MySqlServerVersion(new Version(8,4,0))).Options;
var customer=new User{FirstName="Profile",LastName="Test",Email=Guid.NewGuid()+"@example.invalid",PhoneNumber="+15550100011",PasswordHash="unused-test-password",Role=Role.Customer,IsActive=true};
var other=new User{FirstName="Other",LastName="Test",Email=Guid.NewGuid()+"@example.invalid",PhoneNumber="+15550100012",PasswordHash="unused-test-password",Role=Role.Customer,IsActive=true};
var secret=Convert.ToHexString(RandomNumberGenerator.GetBytes(32));var storage=new FakeStorage();WebApplication? app=null;
try{
 await Schema(true);
 await using(var db=new IdentityDbContext(options)){await db.Database.MigrateAsync();db.Users.AddRange(customer,other);await db.SaveChangesAsync();}
 var builder=WebApplication.CreateBuilder();builder.Logging.ClearProviders();builder.WebHost.UseUrls("http://127.0.0.1:0");
 builder.Configuration.AddInMemoryCollection(new Dictionary<string,string?>{{"Jwt:Issuer","photo-test"},{"Jwt:Audience","photo-test"},{"Jwt:SecretKey",secret}});
 builder.Services.AddDocketSecurity(builder.Configuration);
 builder.Services.AddDbContext<IdentityDbContext>(o=>o.UseMySql(Connection(database),new MySqlServerVersion(new Version(8,4,0))));
 builder.Services.AddScoped<IUserRepository,UserRepository>();builder.Services.AddScoped<IRefreshTokenRepository,RefreshTokenRepository>();builder.Services.AddScoped<IDriverProfileRepository,DriverProfileRepository>();
 builder.Services.AddScoped<DriverAccountService>();builder.Services.AddScoped<IUserService,UserService>();
 var fakeSettings=Options.Create(new EvidenceStorageSettings{CloudName="test",ApiKey="test-key",ApiSecret="test-secret",Folder="test"});
 builder.Services.AddSingleton(fakeSettings);
 builder.Services.AddSingleton(new PrivateProfilePhotos(new HttpClient(storage),fakeSettings));
 builder.Services.AddControllers().AddApplicationPart(typeof(ProfilePhotosController).Assembly).AddJsonOptions(o=>o.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
 builder.Services.AddRateLimiter(o=>o.AddPolicy("profile-photo",ctx=>RateLimitPartition.GetFixedWindowLimiter("test",_=>new FixedWindowRateLimiterOptions{PermitLimit=1000,Window=TimeSpan.FromMinutes(1)})));
 app=builder.Build();app.UseMiddleware<ExceptionHandlingMiddleware>();app.UseAuthentication();app.UseRateLimiter();app.UseAuthorization();app.MapControllers();await app.StartAsync();
 using var http=new HttpClient{BaseAddress=new Uri(app.Urls.Single())};
 string Token(Guid id,string role="Customer")=>new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken("photo-test","photo-test",new[]{new Claim("sub",id.ToString()),new Claim("role",role)},expires:DateTime.UtcNow.AddMinutes(5),signingCredentials:new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret)),SecurityAlgorithms.HmacSha256)));
 async Task<HttpResponseMessage> Upload(byte[] bytes,string? token){var form=new MultipartFormDataContent();var file=new ByteArrayContent(bytes);file.Headers.ContentType=new MediaTypeHeaderValue("image/png");form.Add(file,"photo","photo.png");using var request=new HttpRequestMessage(HttpMethod.Post,"/api/users/me/photo"){Content=form};if(token!=null)request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);return await http.SendAsync(request);}
 async Task<HttpResponseMessage> Read(string token){using var request=new HttpRequestMessage(HttpMethod.Get,"/api/users/me/photo");request.Headers.Authorization=new AuthenticationHeaderValue("Bearer",token);return await http.SendAsync(request);}
 var token=Token(customer.Id);var otherToken=Token(other.Id);
 using(var response=await Upload(png,null))Check(response.StatusCode==HttpStatusCode.Unauthorized,"anonymous uploads are denied");
 using(var response=await Upload(png,Token(customer.Id,"Driver")))Check(response.StatusCode==HttpStatusCode.Forbidden,"driver role cannot call Customer photo upload");
 using(var response=await Read(token))Check(response.StatusCode==HttpStatusCode.NotFound,"missing photo returns 404");
 foreach(var bytes in new[]{Array.Empty<byte>(),Encoding.UTF8.GetBytes("%PDF-invalid"),new byte[5*1024*1024+1]}){using var response=await Upload(bytes,token);Check(response.StatusCode==HttpStatusCode.BadRequest,"empty, spoofed or oversized image is rejected");}
 using(var response=await Upload(png,token)){Check(response.StatusCode==HttpStatusCode.OK,"valid photo uploads successfully");var dto=await response.Content.ReadFromJsonAsync<JsonElement>();Check(dto.GetProperty("profilePhotoVersion").GetString()?.Length==32,"updated profile returns a persistent photo version");}
 string firstKey,firstVersion;
 await using(var db=new IdentityDbContext(options)){var saved=await db.Users.SingleAsync(u=>u.Id==customer.Id);firstKey=saved.ProfilePhotoObjectKey!;firstVersion=saved.ProfilePhotoVersion!;Check(saved.ProfilePhotoMediaType=="image/png"&&firstKey.Contains(customer.Id.ToString()),"photo reference is persisted on the correct account");}
 using(var response=await Read(token)){Check(response.IsSuccessStatusCode&&(await response.Content.ReadAsByteArrayAsync()).SequenceEqual(png),"owner can download photo");Check(response.Headers.CacheControl?.NoStore==true,"private photo response cannot be stored in browser caches");}
 using(var response=await Read(otherToken))Check(response.StatusCode==HttpStatusCode.NotFound,"another customer cannot read this account photo");
 using(var response=await Upload(png,token))Check(response.IsSuccessStatusCode,"photo can be replaced");
 Check(!storage.Images.ContainsKey(firstKey)&&storage.Images.Count==1,"replacement removes only the previous owned image");
 storage.FailNext=true;using(var response=await Upload(png,token))Check(response.StatusCode==HttpStatusCode.ServiceUnavailable,"storage failure is actionable");
 Check(storage.Images.Count==1,"storage failure retains the previous working photo");
 storage.Race=true;
 var raced=await Task.WhenAll(Upload(png,token),Upload(png,token));
 Check(raced.Count(r=>r.StatusCode==HttpStatusCode.OK)==1&&raced.Count(r=>r.StatusCode==HttpStatusCode.Conflict)==1,"concurrent replacements have one winner and a retryable conflict");
 foreach(var response in raced)response.Dispose();
 Check(storage.Images.Count==1,"concurrency conflict cleans up the losing uploaded image");
 Console.WriteLine($"PASS {checks} profile-photo integration checks");
}finally{if(app!=null)await app.DisposeAsync();await Schema(false);}

sealed class FakeStorage:HttpMessageHandler{
 public ConcurrentDictionary<string,byte[]> Images=new();public bool FailNext;public bool Race;private int raced;private readonly TaskCompletionSource barrier=new(TaskCreationOptions.RunContinuationsAsynchronously);
 protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct){
  if(request.RequestUri!.AbsolutePath.EndsWith("/upload")){
   if(FailNext){FailNext=false;return new(HttpStatusCode.ServiceUnavailable);}
   var fields=new Dictionary<string,string>();byte[]? bytes=null;
   foreach(var part in (MultipartFormDataContent)request.Content!){var name=part.Headers.ContentDisposition!.Name!.Trim('"');if(name=="file")bytes=await part.ReadAsByteArrayAsync(ct);else fields[name]=await part.ReadAsStringAsync(ct);}
   if(fields["type"]!="authenticated"||fields["overwrite"]!="false"||!fields["transformation"].Contains("512"))throw new Exception("Storage privacy/size constraints missing");
   var key=fields["public_id"];Images[key]=bytes!;
   if(Race){if(Interlocked.Increment(ref raced)==2)barrier.TrySetResult();await barrier.Task.WaitAsync(ct);}
   return new(HttpStatusCode.OK){Content=JsonContent.Create(new{public_id=key,type="authenticated"})};
  }
  if(request.RequestUri.AbsolutePath.EndsWith("/destroy")){
   var fields=QueryHelpers.ParseQuery(await request.Content!.ReadAsStringAsync(ct));Images.TryRemove(fields["public_id"].ToString(),out _);return new(HttpStatusCode.OK){Content=JsonContent.Create(new{result="ok"})};
  }
  var query=QueryHelpers.ParseQuery(request.RequestUri.Query);
  if(query["type"]!="authenticated"||query["format"]!="png"||!query.ContainsKey("signature"))throw new Exception("Unsigned download");
  return Images.TryGetValue(query["public_id"].ToString(),out var content)?new(HttpStatusCode.OK){Content=new ByteArrayContent(content)}:new(HttpStatusCode.NotFound);
 }
}
