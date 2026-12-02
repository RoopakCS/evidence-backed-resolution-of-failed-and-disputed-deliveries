using System.ComponentModel.DataAnnotations;
using System.Data;
using System.Net.Mail;
using System.Text;
using IdentityService.Data;
using IdentityService.Models;
using IdentityService.Models.Enums;
using Microsoft.EntityFrameworkCore;

namespace IdentityService.Bootstrap;

internal static class AdminBootstrapCommand
{
    public static async Task RunAsync(IServiceProvider services)
    {
        if (Console.IsInputRedirected)
        {
            throw new InvalidOperationException(
                "Run this command from an interactive terminal so the password can be entered without echo.");
        }

        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();

        if (await db.Users.AnyAsync(user => user.Role == Role.Administrator))
        {
            throw new InvalidOperationException(
                "An Administrator already exists. This command only bootstraps the first administrator.");
        }

        var firstName = ReadRequiredText("First name", 100);
        var lastName = ReadRequiredText("Last name", 100);
        var email = ReadEmail();
        var phoneNumber = ReadPhoneNumber();
        var password = ReadPasswordWithConfirmation();

        await using var transaction = await db.Database.BeginTransactionAsync(
            IsolationLevel.Serializable);

        if (await db.Users.AnyAsync(user => user.Role == Role.Administrator))
        {
            throw new InvalidOperationException(
                "An Administrator was created while this command was running. No account was added.");
        }

        if (await db.Users.AnyAsync(user => user.Email == email))
        {
            throw new InvalidOperationException(
                "An account with that email already exists. No account was added.");
        }

        if (await db.Users.AnyAsync(user => user.PhoneNumber == phoneNumber))
        {
            throw new InvalidOperationException(
                "An account with that phone number already exists. No account was added.");
        }

        var now = DateTime.UtcNow;
        var administrator = new User
        {
            FirstName = firstName,
            LastName = lastName,
            Email = email,
            PhoneNumber = phoneNumber,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(password),
            Role = Role.Administrator,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        db.Users.Add(administrator);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();

        Console.WriteLine("The initial Administrator account was created.");
        Console.WriteLine("Sign in through POST /api/auth/login using the account you entered.");
    }

    private static string ReadRequiredText(string label, int maxLength)
    {
        while (true)
        {
            Console.Write($"{label}: ");
            var value = Console.ReadLine();
            if (value is null)
            {
                throw new InvalidOperationException(
                    $"Input ended before {label} was provided.");
            }

            var trimmed = value.Trim();
            if (trimmed.Length > 0 && trimmed.Length <= maxLength)
            {
                return trimmed;
            }

            Console.WriteLine($"{label} is required and must be at most {maxLength} characters.");
        }
    }

    private static string ReadEmail()
    {
        while (true)
        {
            var email = ReadRequiredText("Email", 255);
            if (
                MailAddress.TryCreate(email, out var parsed) &&
                string.Equals(parsed.Address, email, StringComparison.OrdinalIgnoreCase))
            {
                return email.ToLowerInvariant();
            }

            Console.WriteLine("Enter a valid email address.");
        }
    }

    private static string ReadPhoneNumber()
    {
        while (true)
        {
            var phoneNumber = ReadRequiredText("Phone number", 20);
            if (new PhoneAttribute().IsValid(phoneNumber))
            {
                return phoneNumber;
            }

            Console.WriteLine("Enter a valid phone number.");
        }
    }

    private static string ReadPasswordWithConfirmation()
    {
        while (true)
        {
            var password = ReadHidden("Password (8-100 characters): ");
            if (password.Length is < 8 or > 100)
            {
                Console.WriteLine("Password must be between 8 and 100 characters.");
                continue;
            }

            var confirmation = ReadHidden("Confirm password: ");
            if (string.Equals(password, confirmation, StringComparison.Ordinal))
            {
                return password;
            }

            Console.WriteLine("Passwords do not match. Try again.");
        }
    }

    private static string ReadHidden(string prompt)
    {
        Console.Write(prompt);
        var value = new StringBuilder();

        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter)
            {
                Console.WriteLine();
                return value.ToString();
            }

            if (key.Key == ConsoleKey.Backspace)
            {
                if (value.Length > 0)
                {
                    value.Length--;
                }

                continue;
            }

            if (!char.IsControl(key.KeyChar))
            {
                value.Append(key.KeyChar);
            }
        }
    }
}
